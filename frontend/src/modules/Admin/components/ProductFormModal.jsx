import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { FiSave, FiX, FiUpload, FiArrowLeft } from "react-icons/fi";
import { motion, AnimatePresence } from "framer-motion";
import { useCategoryStore } from "../../../shared/store/categoryStore";
import { useBrandStore } from "../../../shared/store/brandStore";
import {
  getProductById,
  createProduct,
  updateProduct,
  getAllVendors,
  uploadAdminImage,
} from "../services/adminService";
import CategorySelector from "./CategorySelector";
import AnimatedSelect from "./AnimatedSelect";
import toast from "react-hot-toast";
import ProductShippingFields, {
  emptyProductShipping,
  productShippingFromProduct,
  productShippingPayload,
} from "../../../shared/components/Product/ProductShippingFields";
import Button from "./Button";
import ExcelUpload from "../../../shared/components/ExcelUpload";
import { syncVariantPricesWithAxes } from "../../Vendor/utils/variantHelpers";

// Indian GST slabs. Blank = the store default from Admin → Settings → Tax.
const GST_SLABS = [0, 0.25, 3, 5, 12, 18, 28];

const emptyForm = () => ({
  name: "",
  unit: "",
  price: "",
  originalPrice: "",
  image: "",
  images: [],
  categoryId: null,
  subcategoryId: null,
  brandId: null,
  vendorId: "",
  lowStockThreshold: "",
  stockQuantity: "",
  totalAllowedQuantity: "",
  minimumOrderQuantity: "",
  warrantyPeriod: "",
  guaranteePeriod: "",
  hsnCode: "",
  taxRate: "",
  flashSale: false,
  isNewArrival: false,
  isFeatured: false,
  isActive: true,
  sellerHidden: false,
  codAllowed: true,
  returnable: true,
  cancelable: true,
  description: "",
  tags: [],
  variants: {
    sizes: [],
    colors: [],
    materials: [],
    attributes: [],
    prices: {},
    stockMap: {},
    imageMap: {},
    defaultVariant: {},
    defaultSelection: {},
  },
  seoTitle: "",
  seoDescription: "",
  relatedProducts: [],
  faqs: [],
  shipping: emptyProductShipping(),
});

const ProductFormModal = ({ isOpen, onClose, productId, onSuccess, asPage = false }) => {
  const location = useLocation();
  const isAppRoute = location.pathname.startsWith("/app");
  const isEdit = productId && productId !== "new";

  const { categories, initialize: initCategories } = useCategoryStore();
  const { brands, initialize: initBrands } = useBrandStore();
  const [vendors, setVendors] = useState([]);
  const [isUploadingMainImage, setIsUploadingMainImage] = useState(false);
  const [isUploadingGallery, setIsUploadingGallery] = useState(false);
  const [variantAxisInput, setVariantAxisInput] = useState({
    sizes: "",
    colors: "",
  });

  const [formData, setFormData] = useState(emptyForm);
  const [tagInput, setTagInput] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  // What the form looked like when it opened, to warn before throwing edits away.
  const baselineRef = useRef(JSON.stringify(emptyForm()));
  const pendingCategoryRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const extractId = (value) => {
    if (!value) return "";
    if (typeof value === "string") return value;
    if (typeof value === "object") return value._id || value.id || "";
    return String(value);
  };

  useEffect(() => {
    initCategories();
    initBrands();
  }, [initCategories, initBrands]);

  useEffect(() => {
    const fetchVendors = async () => {
      try {
        // Every seller, not only approved ones, so editing a suspended seller's product still works.
        const response = await getAllVendors({ limit: 500 });
        const vendorRows = response.data?.vendors || [];
        setVendors(vendorRows);
      } catch (error) {
        setVendors([]);
      }
    };

    fetchVendors();
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    setTagInput("");
    if (!isEdit) {
      const fresh = emptyForm();
      setFormData(fresh);
      baselineRef.current = JSON.stringify(fresh);
      return undefined;
    }
    (async () => {
      try {
        const response = await getProductById(productId);
        const product = response.data;
        if (cancelled || !product) return;
        const productCategoryId = extractId(product.categoryId);
        pendingCategoryRef.current = productCategoryId || null;
        const loaded = {
          ...emptyForm(),
          name: product.name || "",
          unit: product.unit || "",
          price: product.price ?? "",
          originalPrice: product.originalPrice ?? "",
          image: product.image || "",
          images: product.images || [],
          categoryId: productCategoryId || null,
          subcategoryId: null,
          brandId: extractId(product.brandId) || null,
          vendorId: extractId(product.vendorId) || "",
          stockQuantity: product.stockQuantity ?? "",
          lowStockThreshold: product.lowStockThreshold ?? "",
          totalAllowedQuantity: product.totalAllowedQuantity || "",
          minimumOrderQuantity: product.minimumOrderQuantity || "",
          warrantyPeriod: product.warrantyPeriod || "",
          guaranteePeriod: product.guaranteePeriod || "",
          hsnCode: product.hsnCode || "",
          taxRate: product.taxRate ?? "",
          flashSale: !!product.flashSale,
          isNewArrival: !!product.isNewArrival,
          isFeatured: !!product.isFeatured,
          isActive: product.isActive !== false,
          sellerHidden: product.isVisible === false,
          codAllowed: product.codAllowed !== false,
          returnable: product.returnable !== false,
          cancelable: product.cancelable !== false,
          description: product.description || "",
          tags: Array.isArray(product.tags) ? product.tags : [],
          variants: {
            sizes: product.variants?.sizes || [],
            colors: product.variants?.colors || [],
            materials: product.variants?.materials || [],
            attributes: product.variants?.attributes || [],
            prices: product.variants?.prices || {},
            stockMap: product.variants?.stockMap || {},
            imageMap: product.variants?.imageMap || {},
            defaultVariant: product.variants?.defaultVariant || {},
            defaultSelection: product.variants?.defaultSelection || {},
          },
          seoTitle: product.seoTitle || "",
          seoDescription: product.seoDescription || "",
          relatedProducts: product.relatedProducts || [],
          faqs: Array.isArray(product.faqs) ? product.faqs : [],
          shipping: productShippingFromProduct(product),
        };
        setFormData(loaded);
        baselineRef.current = JSON.stringify(loaded);
      } catch {
        if (!cancelled) {
          toast.error("Failed to fetch product details");
          onCloseRef.current?.();
        }
      }
    })();
    return () => { cancelled = true; };
  }, [isOpen, isEdit, productId]);

  // A product saved in a sub-category opens with its parent + sub-category picked.
  // Runs once categories are available; touches only those two fields.
  useEffect(() => {
    const id = pendingCategoryRef.current;
    if (!id || !categories.length) return;
    const category = categories.find((cat) => String(cat.id) === String(id) || String(cat._id) === String(id));
    pendingCategoryRef.current = null;
    if (!category?.parentId) return;
    const parentId = extractId(category.parentId);
    setFormData((prev) => {
      const next = { ...prev, categoryId: parentId, subcategoryId: id };
      const base = JSON.parse(baselineRef.current);
      baselineRef.current = JSON.stringify({ ...base, categoryId: parentId, subcategoryId: id });
      return next;
    });
  }, [categories, formData.categoryId]);

  const isDirty = JSON.stringify(formData) !== baselineRef.current;
  const isUploading = isUploadingMainImage || isUploadingGallery;

  // Ask before throwing away unsaved changes (Cancel, X or clicking outside).
  const requestClose = () => {
    if (isSaving) return;
    if (isDirty && !window.confirm("Discard your unsaved changes to this product?")) return;
    onClose();
  };

  const addTags = (raw) => {
    const incoming = String(raw || "").split(",").map((t) => t.trim()).filter(Boolean);
    if (!incoming.length) return;
    setFormData((prev) => {
      const seen = new Set((prev.tags || []).map((t) => t.toLowerCase()));
      const merged = [...(prev.tags || [])];
      incoming.forEach((t) => { if (!seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); merged.push(t.slice(0, 40)); } });
      return { ...prev, tags: merged.slice(0, 30) };
    });
    setTagInput("");
  };
  const removeTag = (tag) => setFormData((prev) => ({ ...prev, tags: (prev.tags || []).filter((t) => t !== tag) }));

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type?.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image size should be less than 5MB");
      return;
    }

    setIsUploadingMainImage(true);
    try {
      const response = await uploadAdminImage(file, "products");
      const imageUrl = response?.data?.url;
      if (!imageUrl) {
        toast.error("Image upload failed");
        return;
      }
      setFormData((prev) => ({
        ...prev,
        image: imageUrl,
      }));
      toast.success("Image uploaded");
    } catch (error) {
      // Error toast handled by api interceptor
    } finally {
      setIsUploadingMainImage(false);
      e.target.value = "";
    }
  };

  const handleGalleryUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    // Validate all files
    const validFiles = files.filter((file) => {
      if (!file.type.startsWith("image/")) {
        toast.error(`${file.name} is not an image file`);
        return false;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`${file.name} size should be less than 5MB`);
        return false;
      }
      return true;
    });

    if (validFiles.length === 0) return;

    setIsUploadingGallery(true);
    try {
      const uploadResults = await Promise.allSettled(
        validFiles.map((file) => uploadAdminImage(file, "products"))
      );

      const successfulUrls = uploadResults
        .filter((result) => result.status === "fulfilled")
        .map((result) => result.value?.data?.url)
        .filter(Boolean);

      if (successfulUrls.length > 0) {
        setFormData((prev) => ({
          ...prev,
          images: [...(prev.images || []), ...successfulUrls],
        }));
        toast.success(`${successfulUrls.length} image(s) added to gallery`);
      }
    } finally {
      setIsUploadingGallery(false);
      e.target.value = "";
    }
  };

  const removeGalleryImage = (index) => {
    setFormData({
      ...formData,
      images: formData.images.filter((_, i) => i !== index),
    });
  };

  const handleFaqChange = (index, field, value) => {
    setFormData((prev) => {
      const nextFaqs = [...(prev.faqs || [])];
      nextFaqs[index] = {
        ...(nextFaqs[index] || { question: "", answer: "" }),
        [field]: value,
      };
      return { ...prev, faqs: nextFaqs };
    });
  };

  const addFaq = () => {
    setFormData((prev) => ({
      ...prev,
      faqs: [...(prev.faqs || []), { question: "", answer: "" }],
    }));
  };

  const removeFaq = (index) => {
    setFormData((prev) => ({
      ...prev,
      faqs: (prev.faqs || []).filter((_, i) => i !== index),
    }));
  };

  const normalizeVariantPart = (value) => String(value || "").trim().toLowerCase();
  const parseVariantAxis = (rawText) => {
    const values = String(rawText || "")
      .split(",")
      .map((entry) => String(entry || "").trim())
      .filter(Boolean);
    const seen = new Set();
    return values.filter((value) => {
      const key = normalizeVariantPart(value);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const createVariantKey = (size = "", color = "") =>
    `${normalizeVariantPart(size)}|${normalizeVariantPart(color)}`;

  // Re-key prices/stock/images for the current axes. Uses the same combination
  // rules as the server, so custom-attribute variants keep their data.
  const syncMaps = (prev, sizes, colors, attributes) =>
    syncVariantPricesWithAxes(
      prev.variants?.prices || {},
      prev.variants?.stockMap || {},
      prev.variants?.imageMap || {},
      sizes,
      colors,
      attributes,
      prev.price
    );

  const updateVariantAxes = (axis, rawText) => {
    const parsed = parseVariantAxis(rawText);
    setFormData((prev) => {
      const nextSizes = axis === "sizes" ? parsed : (prev.variants?.sizes || []);
      const nextColors = axis === "colors" ? parsed : (prev.variants?.colors || []);
      const synced = syncMaps(prev, nextSizes, nextColors, prev.variants?.attributes || []);
      const prevDefault = prev.variants?.defaultVariant || {};
      const nextDefaultSize = String(prevDefault.size || "");
      const nextDefaultColor = String(prevDefault.color || "");

      return {
        ...prev,
        variants: {
          ...prev.variants,
          sizes: nextSizes,
          colors: nextColors,
          prices: synced.prices,
          stockMap: synced.stockMap,
          imageMap: synced.imageMap,
          defaultVariant: {
            size: nextSizes.includes(nextDefaultSize) ? nextDefaultSize : "",
            color: nextColors.includes(nextDefaultColor) ? nextDefaultColor : "",
          },
        },
      };
    });
  };

  const addVariantAxisValues = (axis, rawInput) => {
    const parsed = parseVariantAxis(rawInput);
    if (!parsed.length) return;
    const current = Array.isArray(formData?.variants?.[axis]) ? formData.variants[axis] : [];
    const merged = parseVariantAxis([...current, ...parsed].join(", "));
    updateVariantAxes(axis, merged.join(", "));
    setVariantAxisInput((prev) => ({ ...prev, [axis]: "" }));
  };

  const removeVariantAxisValue = (axis, valueToRemove) => {
    const current = Array.isArray(formData?.variants?.[axis]) ? formData.variants[axis] : [];
    const next = current.filter((value) => String(value) !== String(valueToRemove));
    updateVariantAxes(axis, next.join(", "));
  };

  const handleVariantAxisInputKeyDown = (axis, e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addVariantAxisValues(axis, variantAxisInput[axis]);
    }
  };

  const variantCombinations = (() => {
    const sizes = Array.isArray(formData?.variants?.sizes) ? formData.variants.sizes : [];
    const colors = Array.isArray(formData?.variants?.colors) ? formData.variants.colors : [];
    const attributes = Array.isArray(formData?.variants?.attributes)
      ? formData.variants.attributes
          .map((attr) => ({
            name: String(attr?.name || "").trim(),
            key: normalizeVariantPart(attr?.name || "").replace(/\s+/g, "_"),
            values: Array.isArray(attr?.values) ? attr.values.filter(Boolean) : [],
          }))
          .filter((attr) => attr.name && attr.key && attr.values.length > 0)
      : [];
    if (attributes.length > 0) {
      // Sizes/colours stay real axes alongside custom attributes.
      if (colors.length && !attributes.some((a) => a.key === "color")) attributes.unshift({ name: "Color", key: "color", values: colors });
      if (sizes.length && !attributes.some((a) => a.key === "size")) attributes.unshift({ name: "Size", key: "size", values: sizes });
      let combos = [{}];
      attributes.forEach((attr) => {
        const next = [];
        combos.forEach((selection) => {
          attr.values.forEach((value) => next.push({ ...selection, [attr.key]: value }));
        });
        combos = next;
      });
      return combos.map((selection) => ({
        selection,
        size: selection.size || "",
        color: selection.color || "",
        key: Object.entries(selection)
          .map(([axis, value]) => [normalizeVariantPart(axis).replace(/\s+/g, "_"), normalizeVariantPart(value)])
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([axis, value]) => `${axis}=${value}`)
          .join("|"),
        label: attributes.map((attr) => `${attr.name}: ${selection[attr.key] || "-"}`).join(" / "),
      }));
    }
    if (sizes.length > 0 && colors.length > 0) {
      return sizes.flatMap((size) =>
        colors.map((color) => ({ size, color, key: createVariantKey(size, color), label: `${size} / ${color}` }))
      );
    }
    if (sizes.length > 0) {
      return sizes.map((size) => ({ size, color: "", key: createVariantKey(size, ""), label: `${size} / Any Color` }));
    }
    if (colors.length > 0) {
      return colors.map((color) => ({ size: "", color, key: createVariantKey("", color), label: `Any Size / ${color}` }));
    }
    return [];
  })();

  const parseAxisValues = (rawText) =>
    String(rawText || "")
      .split(",")
      .map((item) => String(item || "").trim())
      .filter(Boolean);

  const addAttributeRow = () => {
    setFormData((prev) => ({
      ...prev,
      variants: {
        ...prev.variants,
        attributes: [...(prev.variants?.attributes || []), { name: "", values: [] }],
      },
    }));
  };

  const removeAttributeRow = (index) => {
    setFormData((prev) => {
      const attributes = (prev.variants?.attributes || []).filter((_, i) => i !== index);
      const synced = syncMaps(prev, prev.variants?.sizes || [], prev.variants?.colors || [], attributes);
      return { ...prev, variants: { ...prev.variants, attributes, ...synced } };
    });
  };

  const updateAttributeName = (index, name) => {
    setFormData((prev) => {
      const next = [...(prev.variants?.attributes || [])];
      next[index] = { ...(next[index] || {}), name: String(name || "") };
      return { ...prev, variants: { ...prev.variants, attributes: next } };
    });
  };

  const updateAttributeValues = (index, rawValues) => {
    setFormData((prev) => {
      const next = [...(prev.variants?.attributes || [])];
      next[index] = { ...(next[index] || {}), values: parseAxisValues(rawValues), valuesText: String(rawValues ?? "") };
      const synced = syncMaps(prev, prev.variants?.sizes || [], prev.variants?.colors || [], next);
      return { ...prev, variants: { ...prev.variants, attributes: next, ...synced } };
    });
  };

  const handleVariantImageUpload = async (variantKey, file) => {
    if (!file || !variantKey) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image size should be less than 5MB");
      return;
    }

    setIsUploadingGallery(true);
    try {
      const response = await uploadAdminImage(file, "products/variants");
      const imageUrl = response?.data?.url;
      if (!imageUrl) return;
      setFormData((prev) => ({
        ...prev,
        variants: {
          ...prev.variants,
          imageMap: {
            ...(prev.variants?.imageMap || {}),
            [variantKey]: imageUrl,
          },
        },
      }));
      toast.success("Variant image uploaded");
    } finally {
      setIsUploadingGallery(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return; // a second click while saving would create a duplicate
    if (isUploading) {
      toast.error("Wait for the images to finish uploading");
      return;
    }

    const trimmedName = String(formData.name || "").trim();
    const numericPrice = Number(formData.price);
    const numericStockQuantity = Number(formData.stockQuantity);
    const isPriceInvalid =
      formData.price === "" ||
      formData.price === null ||
      Number.isNaN(numericPrice) ||
      numericPrice < 0;
    const isStockQuantityInvalid =
      formData.stockQuantity === "" ||
      formData.stockQuantity === null ||
      Number.isNaN(numericStockQuantity) ||
      numericStockQuantity < 0;

    if (!trimmedName || isPriceInvalid || isStockQuantityInvalid) {
      toast.error("Please fill in all required fields");
      return;
    }
    if (!formData.vendorId) {
      toast.error("Please select a seller");
      return;
    }

    if (!formData.categoryId && !formData.subcategoryId) {
      toast.error("Please select a category");
      return;
    }

    const hasInvalidFaq = (formData.faqs || []).some((faq) => {
      const question = String(faq?.question || "").trim();
      const answer = String(faq?.answer || "").trim();
      return (question && !answer) || (!question && answer);
    });
    if (hasInvalidFaq) {
      toast.error("Each FAQ must have both question and answer");
      return;
    }

    // Determine final categoryId - use subcategoryId if selected, otherwise categoryId
    const finalCategoryId = formData.subcategoryId || formData.categoryId || null;

    if (!finalCategoryId) {
      toast.error("Please select a valid category");
      return;
    }

    const mrp = formData.originalPrice === "" || formData.originalPrice === null
      ? null
      : Number(formData.originalPrice);
    if (mrp !== null && !(mrp > numericPrice)) {
      toast.error("MRP must be higher than the selling price to show a discount (or leave it empty)");
      return;
    }

    const badAttribute = (formData.variants?.attributes || []).find((attr) => {
      const hasName = String(attr?.name || "").trim();
      const hasValues = parseAxisValues(attr?.valuesText ?? (attr?.values || []).join(",")).length > 0;
      return (hasName && !hasValues) || (!hasName && hasValues);
    });
    if (badAttribute) {
      toast.error("Each custom attribute needs a name and at least one value (or remove the row)");
      return;
    }

    // Cleared variant inputs hold "" — drop them so the numeric maps validate.
    const numericMap = (map) =>
      Object.fromEntries(
        Object.entries(map || {}).filter(
          ([, v]) => v !== "" && v !== null && Number.isFinite(Number(v))
        ).map(([k, v]) => [k, Number(v)])
      );

    const taxRate = formData.taxRate === "" || formData.taxRate === null ? undefined : Number(formData.taxRate);
    const submissionData = {
      ...formData,
      ...productShippingPayload(formData.shipping),
      shipping: undefined,
      sellerHidden: undefined,
      isVisible: undefined, // the seller's own on/off switch; the admin uses isActive
      taxRate,
      tags: (formData.tags || []).map((t) => String(t).trim()).filter(Boolean),
      variants: {
        ...(formData.variants || {}),
        prices: numericMap(formData.variants?.prices),
        stockMap: numericMap(formData.variants?.stockMap),
      },
      price: parseFloat(formData.price),
      originalPrice: formData.originalPrice
        ? parseFloat(formData.originalPrice)
        : null,
      stockQuantity: parseInt(formData.stockQuantity),
      lowStockThreshold: formData.lowStockThreshold === "" || formData.lowStockThreshold === undefined ? undefined : Math.max(0, parseInt(formData.lowStockThreshold, 10) || 0),
      stock: undefined,
      totalAllowedQuantity: formData.totalAllowedQuantity
        ? parseInt(formData.totalAllowedQuantity)
        : null,
      minimumOrderQuantity: formData.minimumOrderQuantity
        ? parseInt(formData.minimumOrderQuantity)
        : null,
      categoryId: finalCategoryId,
      subcategoryId: formData.subcategoryId || null,
      brandId: formData.brandId || null,
      vendorId: formData.vendorId || null,
      faqs: (formData.faqs || [])
        .map((faq) => ({
          question: String(faq?.question || "").trim(),
          answer: String(faq?.answer || "").trim(),
        }))
        .filter((faq) => faq.question && faq.answer),
    };

    setIsSaving(true);
    try {
      if (isEdit) {
        await updateProduct(productId, submissionData);
        toast.success("Product updated");
      } else {
        await createProduct(submissionData);
        toast.success("Product created");
      }
      baselineRef.current = JSON.stringify(formData);
      if (onSuccess) onSuccess();
      onClose();
    } catch {
      // Error is handled in interceptor
    } finally {
      setIsSaving(false);
    }
  };

  const formFields = (
                <form id="admin-product-form" onSubmit={handleSubmit} className={asPage ? "grid grid-cols-1 lg:grid-cols-12 gap-5 items-start" : "space-y-5"}>
                  <div className={asPage ? "lg:col-span-8 space-y-5 min-w-0" : "space-y-5"}>
                  {/* Basic Information */}
                  <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-4 pb-2.5 border-b border-gray-100">
                      Basic Information
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Product Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          name="name"
                          value={formData.name}
                          onChange={handleChange}
                          required
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Unit
                        </label>
                        <input
                          type="text"
                          name="unit"
                          value={formData.unit}
                          onChange={handleChange}
                          placeholder="e.g., Piece, Kilogram, Gram"
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Category <span className="text-red-500">*</span>
                        </label>
                        <CategorySelector
                          value={formData.categoryId}
                          subcategoryId={formData.subcategoryId}
                          onChange={handleChange}
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Brand <span className="font-normal text-gray-400">(optional)</span>
                        </label>
                        <AnimatedSelect
                          name="brandId"
                          value={formData.brandId || ""}
                          onChange={handleChange}
                          placeholder="No brand"
                          options={[
                            { value: "", label: "No brand" },
                            ...brands
                              .filter((brand) => brand.isActive !== false)
                              .map((brand) => ({
                                value: String(brand.id),
                                label: brand.name,
                              })),
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Seller <span className="text-red-500">*</span>
                        </label>
                        <AnimatedSelect
                          name="vendorId"
                          value={formData.vendorId || ""}
                          onChange={handleChange}
                          placeholder="Select seller"
                          options={[
                            { value: "", label: "Select seller" },
                            ...vendors.map((vendor) => ({
                              value: String(vendor._id || vendor.id),
                              label: `${vendor.storeName || vendor.name || "Seller"}${vendor.status && vendor.status !== "approved" ? ` (${vendor.status})` : ""}`,
                            })),
                          ]}
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Description
                        </label>
                        <textarea
                          name="description"
                          value={formData.description}
                          onChange={handleChange}
                          rows={3}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="Product description..."
                        />
                      </div>
                    </div>
                  </div>

                  {/* Pricing */}
                  <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-4 pb-2.5 border-b border-gray-100">
                      Pricing
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Selling Price <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="number"
                          name="price"
                          value={formData.price}
                          onChange={handleChange}
                          required
                          min="0"
                          step="0.01"
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          MRP / Original Price (optional)
                        </label>
                        <input
                          type="number"
                          name="originalPrice"
                          value={formData.originalPrice}
                          onChange={handleChange}
                          min="0"
                          step="0.01"
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          GST rate
                        </label>
                        <AnimatedSelect
                          name="taxRate"
                          value={formData.taxRate === "" || formData.taxRate === null ? "" : String(formData.taxRate)}
                          onChange={handleChange}
                          options={[
                            { value: "", label: "Store default" },
                            ...GST_SLABS.map((r) => ({ value: String(r), label: `${r}%` })),
                          ]}
                        />
                        <p className="mt-1 text-xs text-gray-500">Charged on this product at checkout. Set many at once in Products → Tax &amp; Pricing.</p>
                      </div>

                    </div>
                    <p className="mt-2 text-xs text-gray-500">
                      Customers see a discount only when MRP is higher than the selling price.
                    </p>
                  </div>

                  {/* Product Media */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-2.5 border-b border-gray-100">
                      <h3 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                        <FiUpload className="text-gray-700" />
                        Product Media
                      </h3>
                      {(isUploadingMainImage || isUploadingGallery) && (
                        <span className="text-xs font-semibold text-primary-700 bg-primary-50 px-2.5 py-1 rounded-full">
                          Uploading images…
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                      {/* Main Image */}
                      <div className="sm:col-span-5">
                        <h4 className="text-xs font-semibold text-gray-700 mb-2">
                          Main Cover Image
                        </h4>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageUpload}
                          className="hidden"
                          id="main-image-upload-modal"
                          disabled={isUploadingMainImage}
                        />
                        {formData.image ? (
                          <div className="relative rounded-xl border border-gray-200 bg-gray-50 overflow-hidden aspect-square max-w-[220px]">
                            <img
                              src={formData.image}
                              alt="Main Preview"
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.target.style.display = "none";
                              }}
                            />
                            <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
                              <label
                                htmlFor="main-image-upload-modal"
                                className="flex-1 h-8 rounded-lg bg-white/95 border border-gray-200 text-gray-800 text-xs font-semibold flex items-center justify-center cursor-pointer hover:bg-white shadow-sm"
                              >
                                {isUploadingMainImage ? "Uploading..." : "Change"}
                              </label>
                              <button
                                type="button"
                                onClick={() => setFormData({ ...formData, image: "" })}
                                className="px-2.5 h-8 text-xs text-red-600 bg-white/95 border border-gray-200 hover:bg-red-50 rounded-lg transition-colors font-semibold shadow-sm"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ) : (
                          <label
                            htmlFor="main-image-upload-modal"
                            className={`aspect-square max-w-[220px] flex flex-col items-center justify-center gap-2 p-4 border-2 border-dashed border-gray-300 rounded-xl transition-colors bg-white text-center ${isUploadingMainImage ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-gray-900 hover:bg-gray-50/70"}`}>
                            <FiUpload className="text-lg text-gray-600" />
                            <span className="text-xs font-semibold text-gray-700">
                              {isUploadingMainImage ? "Uploading..." : "Upload Main Image"}
                            </span>
                          </label>
                        )}
                      </div>

                      {/* Product Gallery */}
                      <div className="sm:col-span-7">
                        <div className="flex items-center justify-between mb-2">
                          <h4 className="text-xs font-semibold text-gray-700">
                            Gallery Images (Multiple)
                          </h4>
                          {formData.images?.length > 0 && (
                            <span className="text-[11px] text-gray-500 tabular-nums">{formData.images.length} added</span>
                          )}
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handleGalleryUpload}
                          className="hidden"
                          id="gallery-upload-modal"
                          disabled={isUploadingGallery}
                        />
                        <label
                          htmlFor="gallery-upload-modal"
                          className={`flex items-center justify-center gap-2 w-full h-11 px-4 border-2 border-dashed border-gray-300 rounded-xl transition-colors bg-white ${isUploadingGallery ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-gray-900 hover:bg-gray-50/70"}`}>
                          <FiUpload className="text-sm text-gray-600" />
                          <span className="text-xs font-semibold text-gray-700">
                            {isUploadingGallery ? "Uploading Gallery Images..." : "Choose Gallery Images"}
                          </span>
                        </label>
                        {formData.images && formData.images.length > 0 && (
                          <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                            {formData.images.map((img, index) => (
                              <div key={index} className="relative group aspect-square rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                                <img
                                  src={img}
                                  alt={`Gallery ${index + 1}`}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.target.style.display = "none";
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => removeGalleryImage(index)}
                                  className="absolute top-1.5 right-1.5 w-6 h-6 bg-white/95 text-red-600 border border-gray-200 rounded-full flex items-center justify-center shadow-sm sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-red-50"
                                  title="Remove image"
                                  aria-label={`Remove gallery image ${index + 1}`}>
                                  <FiX className="text-xs" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Inventory */}
                  <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-4 pb-2.5 border-b border-gray-100">
                      Inventory
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Stock Quantity <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="number"
                          name="stockQuantity"
                          value={formData.stockQuantity}
                          onChange={handleChange}
                          required
                          min="0"
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Low stock alert at
                        </label>
                        <input
                          type="number"
                          name="lowStockThreshold"
                          min="0"
                          step="1"
                          value={formData.lowStockThreshold}
                          onChange={handleChange}
                          placeholder="10 (store default)"
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                        />
                        {(() => {
                          const qty = Number(formData.stockQuantity);
                          const limit = formData.lowStockThreshold === "" ? 10 : Number(formData.lowStockThreshold);
                          if (formData.stockQuantity === "" || !Number.isFinite(qty)) return null;
                          const [text, cls] = qty <= 0 ? ["Out of stock", "text-red-600"] : qty <= limit ? ["Low stock", "text-amber-600"] : ["In stock", "text-green-700"];
                          return (
                            <p className="mt-1 text-xs text-gray-500">
                              Status will be <span className={`font-semibold ${cls}`}>{text}</span>. It updates by itself as orders come in; you get a notification when it drops to {limit} or below.
                            </p>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Additional Product Information */}
                  <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-4 pb-2.5 border-b border-gray-100">
                      Additional Product Information
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Total Allowed Quantity
                        </label>
                        <input
                          type="number"
                          name="totalAllowedQuantity"
                          value={formData.totalAllowedQuantity}
                          onChange={handleChange}
                          min="0"
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="Enter total allowed quantity"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Minimum Order Quantity
                        </label>
                        <input
                          type="number"
                          name="minimumOrderQuantity"
                          value={formData.minimumOrderQuantity}
                          onChange={handleChange}
                          min="1"
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="Enter minimum order quantity"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Warranty Period
                        </label>
                        <input
                          type="text"
                          name="warrantyPeriod"
                          value={formData.warrantyPeriod}
                          onChange={handleChange}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="e.g., 1 Year, 6 Months"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Guarantee Period
                        </label>
                        <input
                          type="text"
                          name="guaranteePeriod"
                          value={formData.guaranteePeriod}
                          onChange={handleChange}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="e.g., 1 Year, 6 Months"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          HSN Code
                        </label>
                        <input
                          type="text"
                          name="hsnCode"
                          value={formData.hsnCode}
                          onChange={handleChange}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="Enter HSN Code"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Shipping */}
                  <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                    <ProductShippingFields
                      value={formData.shipping}
                      onChange={(shipping) => setFormData((prev) => ({ ...prev, shipping }))}
                    />
                  </div>

                  {/* Product Variants */}
                  <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-4 pb-2.5 border-b border-gray-100">
                      Product Variants
                    </h3>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Sizes
                        </label>
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-2">
                            {(formData.variants?.sizes || []).map((size) => (
                              <span
                                key={size}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-blue-50 text-blue-700 text-xs border border-blue-200"
                              >
                                {size}
                                <button
                                  type="button"
                                  onClick={() => removeVariantAxisValue("sizes", size)}
                                  className="text-blue-700 hover:text-blue-900"
                                >
                                  <FiX className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={variantAxisInput.sizes}
                              onChange={(e) =>
                                setVariantAxisInput((prev) => ({ ...prev, sizes: e.target.value }))
                              }
                              onKeyDown={(e) => handleVariantAxisInputKeyDown("sizes", e)}
                              onBlur={() => addVariantAxisValues("sizes", variantAxisInput.sizes)}
                              placeholder="Type size and press Enter (e.g. S, M, L)"
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                            />
                            <button
                              type="button"
                              onClick={() => addVariantAxisValues("sizes", variantAxisInput.sizes)}
                              className="px-3 py-2 text-xs font-semibold border border-gray-300 rounded-lg hover:bg-gray-50"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Colors
                        </label>
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-2">
                            {(formData.variants?.colors || []).map((color) => (
                              <span
                                key={color}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs border border-emerald-200"
                              >
                                {color}
                                <button
                                  type="button"
                                  onClick={() => removeVariantAxisValue("colors", color)}
                                  className="text-emerald-700 hover:text-emerald-900"
                                >
                                  <FiX className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={variantAxisInput.colors}
                              onChange={(e) =>
                                setVariantAxisInput((prev) => ({ ...prev, colors: e.target.value }))
                              }
                              onKeyDown={(e) => handleVariantAxisInputKeyDown("colors", e)}
                              onBlur={() => addVariantAxisValues("colors", variantAxisInput.colors)}
                              placeholder="Type color and press Enter (e.g. Red, Blue)"
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                            />
                            <button
                              type="button"
                              onClick={() => addVariantAxisValues("colors", variantAxisInput.colors)}
                              className="px-3 py-2 text-xs font-semibold border border-gray-300 rounded-lg hover:bg-gray-50"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="block text-sm font-semibold text-gray-700">
                            Dynamic Attributes (optional)
                          </label>
                          <button
                            type="button"
                            onClick={addAttributeRow}
                            className="px-2 py-1 text-xs font-semibold border border-gray-300 rounded-lg hover:bg-gray-50"
                          >
                            Add Attribute
                          </button>
                        </div>
                        <div className="space-y-2">
                          {(formData.variants?.attributes || []).map((attribute, index) => (
                            <div key={index} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                              <input
                                type="text"
                                value={attribute?.name || ""}
                                onChange={(e) => updateAttributeName(index, e.target.value)}
                                placeholder="Attribute name"
                                className="md:col-span-3 w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                              />
                              <input
                                type="text"
                                value={attribute?.valuesText ?? (attribute?.values || []).join(", ")}
                                onChange={(e) => updateAttributeValues(index, e.target.value)}
                                placeholder="Values (comma separated)"
                                className="md:col-span-8 w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                              />
                              <button
                                type="button"
                                onClick={() => removeAttributeRow(index)}
                                className="md:col-span-1 px-2 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-gray-600"
                                aria-label="Remove attribute"
                              >
                                <FiX className="w-4 h-4 mx-auto" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                      {variantCombinations.length > 0 && (
                        <div className="border border-gray-200 rounded-xl p-3.5 bg-gray-50/70 space-y-2.5">
                          <div>
                            <p className="text-xs font-bold text-gray-900">
                              Variant Price / Stock / Image
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              Leave price blank to inherit the selling price.
                            </p>
                          </div>
                          <div className="hidden md:grid md:grid-cols-12 gap-3 text-[11px] font-semibold uppercase tracking-wider text-gray-500 px-2">
                            <span className="col-span-4">Option</span>
                            <span className="col-span-3">Price (₹)</span>
                            <span className="col-span-3">Stock</span>
                            <span className="col-span-2">Image</span>
                          </div>
                          <div className="space-y-2">
                            {variantCombinations.map((combo) => (
                              <div key={combo.key} className="bg-white rounded-xl border border-gray-200/90 p-2.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                                <p className="text-xs font-semibold text-gray-800 md:col-span-4 truncate">
                                  {combo.label || ((combo.size || "Any Size") + " / " + (combo.color || "Any Color"))}
                                </p>
                                <div className="md:col-span-3">
                                  <label className="block md:hidden text-[11px] font-medium text-gray-500 mb-1">Price (₹)</label>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={formData.variants?.prices?.[combo.key] ?? ""}
                                    onChange={(e) => {
                                      const nextValue = e.target.value;
                                      setFormData((prev) => ({
                                        ...prev,
                                        variants: {
                                          ...prev.variants,
                                          prices: {
                                            ...(prev.variants?.prices || {}),
                                            [combo.key]: nextValue === "" ? "" : Number(nextValue),
                                          },
                                        },
                                      }));
                                    }}
                                    className="w-full h-9 px-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm tabular-nums"
                                    placeholder="Base price"
                                  />
                                </div>
                                <div className="md:col-span-3">
                                  <label className="block md:hidden text-[11px] font-medium text-gray-500 mb-1">Stock</label>
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    value={formData.variants?.stockMap?.[combo.key] ?? ""}
                                    onChange={(e) => {
                                      const nextValue = e.target.value;
                                      setFormData((prev) => ({
                                        ...prev,
                                        variants: {
                                          ...prev.variants,
                                          stockMap: {
                                            ...(prev.variants?.stockMap || {}),
                                            [combo.key]: nextValue === "" ? "" : Number(nextValue),
                                          },
                                        },
                                      }));
                                    }}
                                    className="w-full h-9 px-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm tabular-nums"
                                    placeholder="Stock"
                                  />
                                </div>
                                <div className="md:col-span-2 flex items-center gap-2">
                                  <input
                                    type="file"
                                    accept="image/*"
                                    id={`admin-variant-image-${combo.key}`}
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleVariantImageUpload(combo.key, file);
                                      e.target.value = "";
                                    }}
                                  />
                                  {formData.variants?.imageMap?.[combo.key] && (
                                    <img
                                      src={formData.variants.imageMap[combo.key]}
                                      alt="Variant"
                                      className="w-9 h-9 rounded-lg object-cover border border-gray-300 flex-shrink-0"
                                    />
                                  )}
                                  <label
                                    htmlFor={`admin-variant-image-${combo.key}`}
                                    className="h-9 px-3 border border-gray-300 rounded-lg text-xs font-medium inline-flex items-center justify-center cursor-pointer hover:bg-gray-100 whitespace-nowrap"
                                  >
                                    {formData.variants?.imageMap?.[combo.key] ? "Change" : "Upload"}
                                  </label>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Product FAQs */}
                  <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                    <div className="flex items-center justify-between mb-4 pb-2.5 border-b border-gray-100">
                      <h3 className="text-base sm:text-lg font-bold text-gray-900">Product FAQs</h3>
                      <button
                        type="button"
                        onClick={addFaq}
                        className="px-3 py-1.5 text-xs font-semibold bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
                      >
                        Add FAQ
                      </button>
                    </div>
                    <div className="space-y-3">
                      {(formData.faqs || []).map((faq, index) => (
                        <div key={index} className="border border-gray-200 rounded-lg p-3 bg-gray-50 space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-gray-600">FAQ #{index + 1}</p>
                            <button
                              type="button"
                              onClick={() => removeFaq(index)}
                              className="text-xs text-red-600 hover:text-red-700"
                            >
                              Remove
                            </button>
                          </div>
                          <input
                            type="text"
                            value={faq.question || ""}
                            onChange={(e) => handleFaqChange(index, "question", e.target.value)}
                            placeholder="Question"
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                          />
                          <textarea
                            value={faq.answer || ""}
                            onChange={(e) => handleFaqChange(index, "answer", e.target.value)}
                            rows={2}
                            placeholder="Answer"
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                          />
                        </div>
                      ))}
                      {(formData.faqs || []).length === 0 && (
                        <p className="text-xs text-gray-500">No FAQs added yet.</p>
                      )}
                    </div>
                  </div>

                  {/* SEO */}
                  <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-4 pb-2.5 border-b border-gray-100">
                      SEO Settings
                    </h3>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          SEO Title
                        </label>
                        <input
                          type="text"
                          name="seoTitle"
                          value={formData.seoTitle}
                          onChange={handleChange}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="SEO optimized title"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          SEO Description
                        </label>
                        <textarea
                          name="seoDescription"
                          value={formData.seoDescription}
                          onChange={handleChange}
                          rows={2}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="SEO meta description"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">
                          Search tags
                        </label>
                        <div className="flex flex-wrap gap-2 mb-2">
                          {(formData.tags || []).map((tag) => (
                            <span key={tag} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-gray-100 text-xs text-gray-700">
                              {tag}
                              <button type="button" onClick={() => removeTag(tag)} aria-label={`Remove tag ${tag}`} className="text-gray-500 hover:text-gray-900"><FiX /></button>
                            </span>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={tagInput}
                          onChange={(e) => setTagInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTags(tagInput); } }}
                          onBlur={() => addTags(tagInput)}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                          placeholder="Type a tag and press Enter (e.g. cotton, summer)"
                        />
                        <p className="mt-1 text-xs text-gray-500">Help customers find this product in search.</p>
                      </div>
                    </div>
                  </div>

                  </div>
                  <div className={asPage ? "lg:col-span-4 space-y-5 lg:sticky lg:top-24 min-w-0" : "grid grid-cols-1 md:grid-cols-2 gap-5"}>
                    {/* Options */}
                    <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                      <h3 className="text-base font-bold text-gray-900 mb-3 pb-2 border-b border-gray-100">
                        Storefront Badges &amp; Status
                      </h3>
                      <div className="space-y-2.5">
                        <label className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            name="flashSale"
                            checked={formData.flashSale}
                            onChange={handleChange}
                            className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                          />
                          <span className="text-sm font-semibold text-gray-700">
                            Flash Sale
                          </span>
                        </label>
                        <label className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            name="isNewArrival"
                            checked={formData.isNewArrival}
                            onChange={handleChange}
                            className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                          />
                          <span className="text-sm font-semibold text-gray-700">
                            New Arrival
                          </span>
                        </label>
                        <label className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            name="isFeatured"
                            checked={formData.isFeatured}
                            onChange={handleChange}
                            className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                          />
                          <span className="text-sm font-semibold text-gray-700">
                            Featured Product
                          </span>
                        </label>
                        <label className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            name="isActive"
                            checked={formData.isActive}
                            onChange={handleChange}
                            className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                          />
                          <span className="text-sm font-semibold text-gray-700">
                            Show in store
                          </span>
                        </label>
                        {formData.sellerHidden && (
                          <p className="text-xs text-amber-700 ml-6">The seller has switched this product off, so customers can&apos;t see it until the seller turns it back on.</p>
                        )}
                      </div>
                    </div>

                    {/* Product Settings */}
                    <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5">
                      <h3 className="text-base font-bold text-gray-900 mb-3 pb-2 border-b border-gray-100">
                        Order Policies
                      </h3>
                      <div className="space-y-2.5">
                        <label className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            name="codAllowed"
                            checked={formData.codAllowed}
                            onChange={handleChange}
                            className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                          />
                          <span className="text-sm font-semibold text-gray-700">
                            COD Allowed
                          </span>
                        </label>
                        <label className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            name="returnable"
                            checked={formData.returnable}
                            onChange={handleChange}
                            className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                          />
                          <span className="text-sm font-semibold text-gray-700">
                            Returnable
                          </span>
                        </label>
                        <label className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            name="cancelable"
                            checked={formData.cancelable}
                            onChange={handleChange}
                            className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                          />
                          <span className="text-sm font-semibold text-gray-700">
                            Cancelable
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                </form>
  );

  if (asPage) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-5 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={requestClose}
              aria-label="Back to products"
              className="w-10 h-10 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 flex items-center justify-center flex-shrink-0 transition-colors">
              <FiArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight truncate">
                {isEdit ? "Edit Product" : "Add New Product"}
              </h1>
              <p className="text-xs sm:text-sm text-gray-500 mt-0.5 truncate">
                {isEdit
                  ? "Update catalog details, pricing, stock, or variants"
                  : "Create a new catalog product for a storefront seller"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
            {!isEdit && <ExcelUpload kind="products" size="sm" onDone={onSuccess} />}
            <Button type="button" onClick={requestClose} disabled={isSaving} variant="secondary" size="sm">
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-product-form"
              variant="primary"
              icon={FiSave}
              disabled={isSaving || isUploading}
              size="sm">
              {isUploading ? "Uploading…" : isSaving ? "Saving…" : isEdit ? "Update Product" : "Create Product"}
            </Button>
          </div>
        </div>
        {formFields}
      </motion.div>
    );
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            onClick={requestClose}
            className="fixed inset-0 bg-black/50 z-[10000]"
          />

          {/* Modal Content - Mobile: Slide up from bottom, Desktop: Center with scale */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={`fixed inset-0 z-[10000] flex ${isAppRoute ? "items-start pt-[10px]" : "items-end"
              } sm:items-center justify-center p-4 pointer-events-none`}>
            <motion.div
              variants={{
                hidden: {
                  y: isAppRoute ? "-100%" : "100%",
                  scale: 0.95,
                  opacity: 0,
                },
                visible: {
                  y: 0,
                  scale: 1,
                  opacity: 1,
                  transition: {
                    type: "spring",
                    damping: 22,
                    stiffness: 350,
                    mass: 0.7,
                  },
                },
                exit: {
                  y: isAppRoute ? "-100%" : "100%",
                  scale: 0.95,
                  opacity: 0,
                  transition: {
                    type: "spring",
                    damping: 30,
                    stiffness: 400,
                  },
                },
              }}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className={`bg-white ${isAppRoute ? "rounded-b-3xl" : "rounded-t-2xl"
                } sm:rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden pointer-events-auto`}
              style={{ willChange: "transform" }}>
              {/* Header */}
              <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-200 bg-white flex-shrink-0">
                <div className="min-w-0 pr-2">
                  <h2 className="text-lg sm:text-xl font-bold text-gray-900 truncate">
                    {isEdit ? "Edit Product" : "Add New Product"}
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-500 mt-0.5 truncate">
                    {isEdit
                      ? "Update catalog details, pricing, stock, or variants"
                      : "Create a new catalog product for a storefront seller"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="Close"
                  className="w-9 h-9 flex items-center justify-center hover:bg-gray-100 rounded-xl transition-colors flex-shrink-0">
                  <FiX className="text-lg text-gray-600" />
                </button>
              </div>

              {/* Form Content - Scrollable */}
              <div className="overflow-y-auto flex-1 p-4 sm:p-6 bg-gray-50/70">
                {formFields}
              </div>

              {/* Sticky Modal Actions Footer */}
              <div className="flex flex-wrap items-center justify-end gap-2.5 px-4 sm:px-6 py-3.5 border-t border-gray-200 bg-white flex-shrink-0">
                {isUploading && <span className="text-xs text-gray-500 mr-auto">Uploading images…</span>}
                <Button
                  type="button"
                  onClick={requestClose}
                  disabled={isSaving}
                  variant="secondary"
                  size="sm">
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="admin-product-form"
                  variant="primary"
                  icon={FiSave}
                  disabled={isSaving || isUploading}
                  size="sm">
                  {isSaving ? "Saving…" : isEdit ? "Update Product" : "Create Product"}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default ProductFormModal;
