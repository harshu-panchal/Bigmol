// Columns of the two Excel templates, and the code that writes and reads them.
// The server checks the values (backend/src/services/bulkUpload.service.js).

export const MAX_ROWS = 500;

const PRODUCT_COLUMNS = [
  { key: "name", label: "Name", required: true, example: "Classic White T-Shirt", help: "Product name customers see." },
  { key: "seller", label: "Seller", required: true, adminOnly: true, example: "", help: "Store name or email of the seller. See the Lists sheet." },
  { key: "category", label: "Category", required: true, example: "Clothing > Men", help: "Category name. If two categories share a name, write the full path. See the Lists sheet." },
  { key: "price", label: "Selling price", required: true, example: 499, help: "In rupees." },
  { key: "originalPrice", label: "MRP", example: 799, help: "Only if higher than the selling price; shows a discount." },
  { key: "stockQuantity", label: "Stock quantity", required: true, example: 50, help: "Whole number. 0 = out of stock." },
  { key: "unit", label: "Unit", example: "Piece", help: "Empty = Piece." },
  { key: "brand", label: "Brand", example: "", help: "Must already exist. See the Lists sheet." },
  { key: "description", label: "Description", example: "Soft cotton, regular fit.", help: "" },
  { key: "image", label: "Image link", example: "https://example.com/shirt.jpg", help: "Web link to the main photo. Pictures pasted into the sheet are not read. You can also add photos later from Edit product." },
  { key: "images", label: "More image links", example: "https://example.com/back.jpg, https://example.com/side.jpg", help: "Separate links with a comma." },
  { key: "sizes", label: "Sizes", example: "S, M, L", help: "Separate with commas. All sizes share the same price and stock; change that later from Edit product." },
  { key: "colors", label: "Colors", example: "White, Black", help: "Separate with commas." },
  { key: "taxRate", label: "GST %", example: 12, help: "Plain number like 12. Empty = the store's default rate." },
  { key: "hsnCode", label: "HSN code", example: "6109", help: "" },
  { key: "tags", label: "Tags", example: "cotton, summer", help: "Words customers may search for, separated by commas." },
  { key: "minimumOrderQuantity", label: "Minimum order quantity", example: 1, help: "" },
  { key: "totalAllowedQuantity", label: "Maximum order quantity", example: 10, help: "Most one customer can buy." },
  { key: "lowStockThreshold", label: "Low stock alert", example: 10, help: "Empty = the store's default." },
  { key: "weightGrams", label: "Weight (grams)", example: 250, help: "Used for delivery charges." },
];

const CATEGORY_COLUMNS = [
  { key: "name", label: "Name", required: true, example: "Men", help: "Category name customers see." },
  { key: "parent", label: "Parent category", example: "Clothing", help: "Empty = main category. The parent can be in this same file or already in the store." },
  { key: "description", label: "Description", example: "Shirts, jeans and more", help: "" },
  { key: "image", label: "Image link", example: "https://example.com/men.jpg", help: "Web link to the photo. Pictures pasted into the sheet are not read." },
  { key: "active", label: "Show in store", example: "Yes", help: "Yes or No. Empty = Yes." },
];

export const columnsFor = (kind, isAdmin) =>
  kind === "categories" ? CATEGORY_COLUMNS : PRODUCT_COLUMNS.filter((c) => isAdmin || !c.adminOnly);

/** "Clothing > Men" for every category, sorted. */
export const categoryPaths = (categories) => {
  const idOf = (v) => String(v?._id ?? v?.id ?? v ?? "");
  const byId = new Map(categories.map((c) => [idOf(c), c]));
  return categories.map((c) => {
    const names = [];
    const seen = new Set();
    for (let at = c; at && !seen.has(idOf(at)); at = byId.get(idOf(at.parentId))) {
      seen.add(idOf(at));
      names.unshift(at.name);
    }
    return names.join(" > ");
  }).sort((a, b) => a.localeCompare(b));
};

const heading = (value) => ({ value, fontWeight: "bold", backgroundColor: "#E5E7EB" });
const cell = (value) => (value === "" || value === undefined ? null : { value, type: typeof value === "number" ? Number : String });

/** lists: [{ title, values }] - the names a person may use, printed on the Lists sheet. */
export const downloadTemplate = async ({ kind, columns, lists }) => {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const longest = Math.max(0, ...lists.map((l) => l.values.length));
  await writeExcelFile([
    {
      sheet: kind === "categories" ? "Categories" : "Products",
      data: [columns.map((c) => heading(c.required ? `${c.label} *` : c.label))],
      columns: columns.map((c) => ({ width: Math.max(16, c.label.length + 4) })),
      stickyRowsCount: 1,
    },
    {
      sheet: "How to fill",
      data: [
        ["Column", "Required", "Example", "Notes"].map(heading),
        ...columns.map((c) => [cell(c.label), cell(c.required ? "Yes" : "No"), cell(c.example), cell(c.help)]),
      ],
      columns: [{ width: 26 }, { width: 10 }, { width: 40 }, { width: 100 }],
    },
    {
      sheet: "Lists",
      data: [
        lists.map((l) => heading(l.title)),
        ...Array.from({ length: longest }, (_, i) => lists.map((l) => cell(l.values[i]))),
      ],
      columns: lists.map(() => ({ width: 36 })),
      stickyRowsCount: 1,
    },
  ]).toFile(`bigmol-${kind}-template.xlsx`);
};

const normalize = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Turns the first sheet's cells into { rows, ignored }. Throws an Error with a message for the person. */
export const rowsFromSheet = (sheet, columns) => {
  const [head = [], ...body] = sheet;
  const byLabel = new Map(columns.map((c) => [normalize(c.label), c]));
  const found = head.map((h) => byLabel.get(normalize(h)));
  const missing = columns.filter((c) => c.required && !found.includes(c)).map((c) => c.label);
  if (missing.length) throw new Error(`The first row of the first sheet is missing: ${missing.join(", ")}. Use the template's headings.`);

  const rows = [];
  body.forEach((cells, i) => {
    const row = {};
    found.forEach((column, at) => {
      const value = cells[at];
      if (!column || value === null || value === undefined || value === "") return;
      row[column.key] = value instanceof Date ? value.toISOString() : value;
    });
    if (Object.keys(row).length) rows.push({ ...row, row: i + 2 }); // Excel's own row number
  });
  if (!rows.length) throw new Error("There are no filled rows in the first sheet.");
  if (rows.length > MAX_ROWS) throw new Error(`This file has ${rows.length} rows. Upload up to ${MAX_ROWS} at a time.`);
  return { rows, ignored: head.filter((h, i) => h && !found[i]).map(String) };
};

export const readExcel = async (file, columns) => {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Choose an Excel file ending in .xlsx. In Excel: File → Save As → Excel Workbook.");
  if (file.size > 5 * 1024 * 1024) throw new Error("This file is over 5 MB. Remove pasted pictures and use image links.");
  const { readSheet } = await import("read-excel-file/browser");
  let sheet;
  try {
    sheet = await readSheet(file);
  } catch {
    throw new Error("This file could not be opened. Save it again as an Excel Workbook (.xlsx).");
  }
  return rowsFromSheet(sheet, columns);
};
