import { useState, useEffect, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FiArrowLeft, FiImage, FiLayers, FiPackage, FiPlus, FiSave, FiShoppingBag, FiTag, FiTrash2, FiUpload, FiX } from "react-icons/fi";
import { motion } from "framer-motion";
import { useVendorAuthStore } from "../../store/vendorAuthStore";
import { useVendorProductStore } from "../../store/vendorProductStore";
import { useCategoryStore } from "../../../../shared/store/categoryStore";
import { useBrandStore } from "../../../../shared/store/brandStore";
import { uploadVendorImage, uploadVendorImages } from "../../services/vendorService";
import CategorySelector from "../../../Admin/components/CategorySelector";
import AnimatedSelect from "../../../Admin/components/AnimatedSelect";
import toast from "react-hot-toast";
import ProductShippingFields, {
  emptyProductShipping,
  productShippingFromProduct,
  productShippingPayload,
} from "../../../../shared/components/Product/ProductShippingFields";
import {
  parseVariantAxis,
  buildVariantCombinations,
  syncVariantPricesWithAxes,
  buildVariantPayload,
  normalizeVariantStateForForm,
} from "../../utils/variantHelpers";

const ProductForm = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const { vendor } = useVendorAuthStore();
  const { fetchProductById, editProduct, addProduct, isSaving } =
    useVendorProductStore();
  const isEdit = id && id !== "new";

  const vendorId = vendor?.id;

  const { categories, initialize: initCategories } = useCategoryStore();
  const { brands, initialize: initBrands } = useBrandStore();

  const [formData, setFormData] = useState({
    name: "",
    unit: "",
    price: "",
    originalPrice: "",
    image: "",
    images: [],
    categoryId: null,
    subcategoryId: null,
    brandId: null,
    stockQuantity: "",
    lowStockThreshold: "",
    totalAllowedQuantity: "",
    minimumOrderQuantity: "",
    warrantyPeriod: "",
    guaranteePeriod: "",
    hsnCode: "",
    flashSale: false,
    isNewArrival: false,
    isFeatured: false,
    isVisible: true,
    codAllowed: true,
    returnable: true,
    cancelable: true,
    taxRate: "",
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
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [variantAxisInput, setVariantAxisInput] = useState({
    sizes: "",
    colors: "",
  });
  const variantCombinations = useMemo(
    () =>
      buildVariantCombinations(
        formData.variants?.sizes || [],
        formData.variants?.colors || [],
        formData.variants?.attributes || []
      ),
    [formData.variants?.sizes, formData.variants?.colors, formData.variants?.attributes]
  );

  const normalizeId = (value) => {
    if (!value) return null;
    if (typeof value === "object") return value._id ?? value.id ?? null;
    return value;
  };

  useEffect(() => {
    initCategories();
    initBrands();
  }, [initCategories, initBrands]);

  useEffect(() => {
    if (!vendorId) {
      toast.error("Please log in to edit products");
      navigate("/vendor/login");
      return;
    }

    if (isEdit) {
      // Always load the full product: the list cache leaves out FAQs and
      // related products, and saving from it would wipe them.
      fetchProductById(id).then((product) => {
        if (!product) {
          toast.error("Product not found");
          navigate("/vendor/products/manage-products");
          return;
        }
        populateForm(product, categories);
      });
    }
  }, [isEdit, id, vendorId, navigate, categories, fetchProductById]);

  const populateForm = (product, cats) => {
    const normalizedCategoryId = normalizeId(product.categoryId);
    const normalizedBrandId = normalizeId(product.brandId);
    const normalizedSubcategoryId = normalizeId(product.subcategoryId);
    const category = cats.find(
      (cat) => String(cat._id ?? cat.id) === String(normalizedCategoryId)
    );
    const normalizedParentCategoryId = normalizeId(category?.parentId);
    const isSubcategory = Boolean(normalizedParentCategoryId);

    const normalizedVariants = normalizeVariantStateForForm(
      product.variants || {},
      product.price
    );

    setFormData({
      name: product.name || "",
      unit: product.unit || "",
      price: product.price || "",
      originalPrice: product.originalPrice || "",
      image: product.image || "",
      images: product.images || [],
      categoryId: isSubcategory
        ? normalizedParentCategoryId
        : normalizedCategoryId || null,
      subcategoryId: isSubcategory
        ? normalizedCategoryId
        : normalizedSubcategoryId || null,
      brandId: normalizedBrandId || null,
      stockQuantity: product.stockQuantity ?? "",
      lowStockThreshold: product.lowStockThreshold ?? "",
      totalAllowedQuantity: product.totalAllowedQuantity || "",
      minimumOrderQuantity: product.minimumOrderQuantity || "",
      warrantyPeriod: product.warrantyPeriod || "",
      guaranteePeriod: product.guaranteePeriod || "",
      hsnCode: product.hsnCode || "",
      flashSale: product.flashSale || false,
      isNewArrival: product.isNewArrival || false,
      isFeatured: product.isFeatured || false,
      isVisible: product.isVisible !== undefined ? product.isVisible : true,
      codAllowed: product.codAllowed !== undefined ? product.codAllowed : true,
      returnable: product.returnable !== undefined ? product.returnable : true,
      cancelable: product.cancelable !== undefined ? product.cancelable : true,
      taxRate: product.taxRate ?? "",
      description: product.description || "",
      tags: product.tags || [],
      variants: normalizedVariants,
      seoTitle: product.seoTitle || "",
      seoDescription: product.seoDescription || "",
      relatedProducts: product.relatedProducts || [],
      faqs: Array.isArray(product.faqs) ? product.faqs : [],
      shipping: productShippingFromProduct(product),
    });
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        toast.error("Please select an image file");
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        toast.error("Image size should be less than 5MB");
        return;
      }

      setIsUploadingMedia(true);
      try {
        const res = await uploadVendorImage(file, "vendors/products");
        const uploaded = res?.data ?? res;
        setFormData((prev) => ({
          ...prev,
          image: uploaded?.url || "",
        }));
        toast.success("Main image uploaded");
      } catch {
        // errors handled by api.js
      } finally {
        setIsUploadingMedia(false);
      }
    }
  };

  const handleGalleryUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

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

    setIsUploadingMedia(true);
    try {
      const res = await uploadVendorImages(validFiles, "vendors/products");
      const uploaded = res?.data ?? res;
      const uploadedUrls = Array.isArray(uploaded)
        ? uploaded.map((u) => u?.url).filter(Boolean)
        : [];

      setFormData((prev) => ({
        ...prev,
        images: [...prev.images, ...uploadedUrls],
      }));
      toast.success(`${uploadedUrls.length} image(s) added to gallery`);
    } catch {
      // errors handled by api.js
    } finally {
      setIsUploadingMedia(false);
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

  const updateVariantAxes = (axis, rawText) => {
    const parsed = parseVariantAxis(rawText);
    const nextSizes = axis === "sizes" ? parsed : (formData.variants?.sizes || []);
    const nextColors = axis === "colors" ? parsed : (formData.variants?.colors || []);
    const synced = syncVariantPricesWithAxes(
      formData.variants?.prices || {},
      formData.variants?.stockMap || {},
      formData.variants?.imageMap || {},
      nextSizes,
      nextColors,
      formData.variants?.attributes || [],
      formData.price
    );

    setFormData((prev) => ({
      ...prev,
      variants: {
        ...prev.variants,
        sizes: nextSizes,
        colors: nextColors,
        prices: synced.prices,
        stockMap: synced.stockMap,
        imageMap: synced.imageMap,
        defaultVariant: {
          size: String(prev.variants?.defaultVariant?.size || ""),
          color: String(prev.variants?.defaultVariant?.color || ""),
        },
      },
    }));
  };

  const updateVariantAttributes = (nextAttributes) => {
    const synced = syncVariantPricesWithAxes(
      formData.variants?.prices || {},
      formData.variants?.stockMap || {},
      formData.variants?.imageMap || {},
      formData.variants?.sizes || [],
      formData.variants?.colors || [],
      nextAttributes,
      formData.price
    );

    setFormData((prev) => ({
      ...prev,
      variants: {
        ...prev.variants,
        attributes: nextAttributes,
        prices: synced.prices,
        stockMap: synced.stockMap,
        imageMap: synced.imageMap,
      },
    }));
  };

  const addAttributeRow = () => {
    const current = Array.isArray(formData.variants?.attributes) ? formData.variants.attributes : [];
    updateVariantAttributes([...current, { name: "", values: [] }]);
  };

  const removeAttributeRow = (index) => {
    const current = Array.isArray(formData.variants?.attributes) ? formData.variants.attributes : [];
    updateVariantAttributes(current.filter((_, i) => i !== index));
  };

  const updateAttributeName = (index, name) => {
    const current = Array.isArray(formData.variants?.attributes) ? formData.variants.attributes : [];
    const next = [...current];
    next[index] = { ...(next[index] || {}), name: String(name || "") };
    updateVariantAttributes(next);
  };

  const updateAttributeValues = (index, rawValues) => {
    const current = Array.isArray(formData.variants?.attributes) ? formData.variants.attributes : [];
    const next = [...current];
    const values = parseVariantAxis(rawValues);
    // valuesText keeps what the vendor typed (commas, spaces) until they finish.
    next[index] = { ...(next[index] || {}), values, valuesText: String(rawValues ?? "") };
    updateVariantAttributes(next);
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

    setIsUploadingMedia(true);
    try {
      const res = await uploadVendorImage(file, "vendors/products/variants");
      const uploaded = res?.data ?? res;
      const imageUrl = uploaded?.url || "";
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
    } catch {
      // api interceptor handles error toast
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!vendorId) {
      toast.error("Please log in to save products");
      return;
    }

    if (!formData.name || !formData.price || formData.stockQuantity === "" || !formData.categoryId) {
      toast.error("Please fill in all required fields");
      return;
    }

    const finalCategoryId = formData.subcategoryId || formData.categoryId || null;

    const parsedPrice = parseFloat(formData.price);
    const parsedOriginalPrice = formData.originalPrice
      ? parseFloat(formData.originalPrice)
      : null;
    const parsedStockQuantity = parseInt(formData.stockQuantity, 10);
    const parsedTotalAllowedQuantity = formData.totalAllowedQuantity
      ? parseInt(formData.totalAllowedQuantity, 10)
      : null;
    const parsedMinimumOrderQuantity = formData.minimumOrderQuantity
      ? parseInt(formData.minimumOrderQuantity, 10)
      : null;
    if (!Number.isFinite(parsedPrice) || !Number.isFinite(parsedStockQuantity)) {
      toast.error("Please enter valid numeric values");
      return;
    }

    if (parsedOriginalPrice !== null && parsedOriginalPrice <= parsedPrice) {
      toast.error("MRP must be higher than the selling price to show a discount (or leave it empty)");
      return;
    }

    const badAttribute = (formData.variants?.attributes || []).find((attr) => {
      const hasName = String(attr?.name || "").trim();
      const hasValues = parseVariantAxis(attr?.valuesText ?? (attr?.values || []).join(",")).length > 0;
      return (hasName && !hasValues) || (!hasName && hasValues);
    });
    if (badAttribute) {
      toast.error("Each custom attribute needs a name and at least one value (or remove the row)");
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

    const payload = {
      ...formData,
      price: parsedPrice,
      originalPrice: parsedOriginalPrice,
      // Blank = the store's default GST rate.
      taxRate: formData.taxRate === "" || formData.taxRate === null ? undefined : Number(formData.taxRate),
      stockQuantity: parsedStockQuantity,
      // Blank = keep the current alert level (new products use the store default).
      lowStockThreshold: formData.lowStockThreshold === "" ? undefined : Math.max(0, parseInt(formData.lowStockThreshold, 10) || 0),
      stock: undefined, // worked out by the server from quantity + alert level
      totalAllowedQuantity: parsedTotalAllowedQuantity,
      minimumOrderQuantity: parsedMinimumOrderQuantity,
      categoryId: finalCategoryId,
      subcategoryId: formData.subcategoryId ? formData.subcategoryId : null,
      brandId: formData.brandId ?? null,
      faqs: (formData.faqs || [])
        .map((faq) => ({
          question: String(faq?.question || "").trim(),
          answer: String(faq?.answer || "").trim(),
        }))
        .filter((faq) => faq.question && faq.answer),
      variants: buildVariantPayload(formData.variants || {}),
      ...productShippingPayload(formData.shipping),
      shipping: undefined,
    };

    let result;
    if (isEdit) {
      result = await editProduct(id, payload);
    } else {
      result = await addProduct(payload);
    }

    if (result) {
      navigate("/vendor/products/manage-products");
    }
  };

  if (!vendorId) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Please log in to manage products</p>
      </div>
    );
  }

  const spNum = Number(formData.price);
  const mrpNum = Number(formData.originalPrice);
  const discountPct =
    formData.originalPrice && Number.isFinite(spNum) && Number.isFinite(mrpNum) && mrpNum > spNum && mrpNum > 0
      ? Math.round(((mrpNum - spNum) / mrpNum) * 100)
      : 0;
  const qtyNum = Number(formData.stockQuantity);
  const stockLimit = formData.lowStockThreshold === "" ? 10 : Number(formData.lowStockThreshold);
  const stockStatus =
    formData.stockQuantity === "" || !Number.isFinite(qtyNum)
      ? null
      : qtyNum <= 0
        ? ["Out of stock", "bg-red-50 text-red-700 border-red-200"]
        : qtyNum <= stockLimit
          ? ["Low stock", "bg-amber-50 text-amber-800 border-amber-200"]
          : ["In stock", "bg-emerald-50 text-emerald-700 border-emerald-200"];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5 pb-6">
      {/* Top Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate("/vendor/products/manage-products")}
            aria-label="Back to products"
            className="w-10 h-10 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 flex items-center justify-center flex-shrink-0 transition-colors"
          >
            <FiArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight truncate">
              {isEdit ? "Edit Product" : "Add New Product"}
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5 truncate">
              {isEdit ? "Update pricing, photos, stock, or variants" : "Fill in product details to publish to your storefront"}
            </p>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => navigate("/vendor/products/manage-products")}
            className="h-10 px-4 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="vendor-product-form"
            disabled={isSaving || isUploadingMedia}
            className="h-10 px-5 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <FiSave className="w-4 h-4" />
            <span>{isUploadingMedia ? "Uploading…" : isSaving ? "Saving…" : isEdit ? "Save Changes" : "Publish Product"}</span>
          </button>
        </div>
      </div>

      {/* Two-Column Structured Workspace */}
      <form
        id="vendor-product-form"
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Main Flow */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Card 1: Basic Information */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-gray-100">
              <span className="w-8 h-8 rounded-lg bg-gray-100 text-gray-700 flex items-center justify-center flex-shrink-0">
                <FiPackage className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-base font-bold text-gray-900">Basic Information</h2>
                <p className="text-xs text-gray-500">Title and product description shown to shoppers</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Product Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                  className="w-full h-11 px-3.5 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm"
                  placeholder="e.g., Handcrafted Stoneware Coffee Mug"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Description
                </label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleChange}
                  rows={4}
                  className="w-full p-3.5 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm leading-relaxed"
                  placeholder="Highlight materials, size, care instructions, or key features..."
                />
              </div>
            </div>
          </section>

          {/* Card 2: Product Media */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-gray-100 text-gray-700 flex items-center justify-center flex-shrink-0">
                  <FiImage className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-gray-900">Product Photos</h2>
                  <p className="text-xs text-gray-500">Upload a clear cover photo and additional gallery angles</p>
                </div>
              </div>
              {isUploadingMedia && (
                <span className="text-xs font-semibold text-primary-700 bg-primary-50 px-2.5 py-1 rounded-full">
                  Uploading media…
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              {/* Main Cover Photo */}
              <div className="sm:col-span-5">
                <p className="text-xs font-semibold text-gray-700 mb-2">Main Cover Image</p>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                  id="main-image-upload"
                />
                {formData.image ? (
                  <div className="relative rounded-xl border border-gray-200 bg-gray-50 overflow-hidden aspect-square">
                    <img
                      src={formData.image}
                      alt="Main preview"
                      className="w-full h-full object-cover"
                      onError={(e) => { e.target.style.display = "none"; }}
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-gray-900/80 text-white text-[10px] font-semibold">
                      Main
                    </span>
                    <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
                      <label
                        htmlFor="main-image-upload"
                        className="flex-1 h-8 rounded-lg bg-white/95 border border-gray-200 text-gray-800 text-xs font-semibold flex items-center justify-center cursor-pointer hover:bg-white shadow-sm"
                      >
                        Replace
                      </label>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, image: "" })}
                        aria-label="Remove main image"
                        className="w-8 h-8 rounded-lg bg-white/95 border border-gray-200 text-red-600 hover:bg-red-50 flex items-center justify-center shadow-sm"
                      >
                        <FiTrash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <label
                    htmlFor="main-image-upload"
                    className="aspect-square flex flex-col items-center justify-center gap-2 p-4 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-gray-900 hover:bg-gray-50/70 transition-colors text-center"
                  >
                    <span className="w-10 h-10 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center">
                      <FiUpload className="w-4 h-4" />
                    </span>
                    <span className="text-xs font-semibold text-gray-800">Upload cover photo</span>
                    <span className="text-[11px] text-gray-500">JPG, PNG or WebP</span>
                  </label>
                )}
              </div>

              {/* Gallery Photos */}
              <div className="sm:col-span-7 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-gray-700">Gallery Images</p>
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
                  id="gallery-upload"
                />
                <label
                  htmlFor="gallery-upload"
                  className="flex items-center justify-center gap-2 w-full h-11 px-4 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-gray-900 hover:bg-gray-50/70 transition-colors text-xs font-semibold text-gray-700"
                >
                  <FiPlus className="w-4 h-4 text-gray-600" />
                  <span>Add Gallery Photos (Multiple)</span>
                </label>
                {formData.images && formData.images.length > 0 ? (
                  <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {formData.images.map((img, index) => (
                      <div key={index} className="relative group aspect-square rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                        <img
                          src={img}
                          alt={`Gallery ${index + 1}`}
                          className="w-full h-full object-cover"
                          onError={(e) => { e.target.style.display = "none"; }}
                        />
                        <button
                          type="button"
                          onClick={() => removeGalleryImage(index)}
                          className="absolute top-1.5 right-1.5 w-6 h-6 bg-white/95 text-red-600 border border-gray-200 rounded-full flex items-center justify-center shadow-sm sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-red-50"
                          title="Remove image"
                          aria-label={`Remove gallery image ${index + 1}`}
                        >
                          <FiX className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 flex-1 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 flex items-center justify-center p-4 text-center text-xs text-gray-500">
                    Extra photos help buyers inspect details and build trust.
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Card 3: Pricing & Inventory */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-gray-100 text-gray-700 flex items-center justify-center flex-shrink-0">
                  <FiTag className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-gray-900">Pricing &amp; Inventory</h2>
                  <p className="text-xs text-gray-500">Selling price, optional MRP discount, GST slab, and stock</p>
                </div>
              </div>
              {discountPct > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold tabular-nums">
                  {discountPct}% OFF · Save ₹{Math.round(mrpNum - spNum)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Selling Price (₹) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-gray-500">₹</span>
                  <input
                    type="number"
                    name="price"
                    value={formData.price}
                    onChange={handleChange}
                    required
                    min="0"
                    step="0.01"
                    className="w-full h-11 pl-7 pr-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm tabular-nums"
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  MRP / Original Price
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-gray-500">₹</span>
                  <input
                    type="number"
                    name="originalPrice"
                    value={formData.originalPrice}
                    onChange={handleChange}
                    min="0"
                    step="0.01"
                    className="w-full h-11 pl-7 pr-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm tabular-nums"
                    placeholder="Optional"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  GST Rate
                </label>
                <select
                  name="taxRate"
                  value={formData.taxRate === "" || formData.taxRate === null ? "" : String(formData.taxRate)}
                  onChange={handleChange}
                  className="w-full h-11 px-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm bg-white"
                >
                  <option value="">Store default</option>
                  {[0, 0.25, 3, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}% GST</option>
                  ))}
                </select>
              </div>
            </div>

            {formData.originalPrice && Number.isFinite(spNum) && Number.isFinite(mrpNum) && mrpNum <= spNum && (
              <p className="text-xs text-red-600 -mt-2">
                MRP should be higher than the selling price to display a discount badge.
              </p>
            )}

            <div className="pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-gray-700">
                    Stock Quantity <span className="text-red-500">*</span>
                  </label>
                  {stockStatus && (
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${stockStatus[1]}`}>
                      {stockStatus[0]}
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  name="stockQuantity"
                  value={formData.stockQuantity}
                  onChange={handleChange}
                  required
                  min="0"
                  className="w-full h-11 px-3.5 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm tabular-nums"
                  placeholder="0"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Low Stock Alert Threshold
                </label>
                <input
                  type="number"
                  name="lowStockThreshold"
                  min="0"
                  step="1"
                  value={formData.lowStockThreshold}
                  onChange={handleChange}
                  placeholder="10 (store default)"
                  className="w-full h-11 px-3.5 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm tabular-nums"
                />
              </div>
            </div>
          </section>

          {/* Card 4: Product Variants */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-gray-100">
              <span className="w-8 h-8 rounded-lg bg-gray-100 text-gray-700 flex items-center justify-center flex-shrink-0">
                <FiLayers className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-base font-bold text-gray-900">Product Variants</h2>
                <p className="text-xs text-gray-500">Add sizes, colours, or custom attributes if this product comes in options</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Sizes</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={variantAxisInput.sizes}
                    onChange={(e) =>
                      setVariantAxisInput((prev) => ({ ...prev, sizes: e.target.value }))
                    }
                    onKeyDown={(e) => handleVariantAxisInputKeyDown("sizes", e)}
                    onBlur={() => addVariantAxisValues("sizes", variantAxisInput.sizes)}
                    placeholder="e.g. S, M, L"
                    className="w-full h-10 px-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => addVariantAxisValues("sizes", variantAxisInput.sizes)}
                    className="h-10 px-3.5 text-xs font-semibold border border-gray-300 rounded-xl hover:bg-gray-50 flex-shrink-0"
                  >
                    Add
                  </button>
                </div>
                {(formData.variants?.sizes || []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {formData.variants.sizes.map((size) => (
                      <span
                        key={size}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-medium border border-blue-200"
                      >
                        {size}
                        <button
                          type="button"
                          onClick={() => removeVariantAxisValue("sizes", size)}
                          className="text-blue-700 hover:text-blue-900"
                          aria-label={`Remove size ${size}`}
                        >
                          <FiX className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Colours</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={variantAxisInput.colors}
                    onChange={(e) =>
                      setVariantAxisInput((prev) => ({ ...prev, colors: e.target.value }))
                    }
                    onKeyDown={(e) => handleVariantAxisInputKeyDown("colors", e)}
                    onBlur={() => addVariantAxisValues("colors", variantAxisInput.colors)}
                    placeholder="e.g. Red, Blue"
                    className="w-full h-10 px-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => addVariantAxisValues("colors", variantAxisInput.colors)}
                    className="h-10 px-3.5 text-xs font-semibold border border-gray-300 rounded-xl hover:bg-gray-50 flex-shrink-0"
                  >
                    Add
                  </button>
                </div>
                {(formData.variants?.colors || []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {formData.variants.colors.map((color) => (
                      <span
                        key={color}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-200"
                      >
                        {color}
                        <button
                          type="button"
                          onClick={() => removeVariantAxisValue("colors", color)}
                          className="text-emerald-700 hover:text-emerald-900"
                          aria-label={`Remove colour ${color}`}
                        >
                          <FiX className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-gray-100">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-semibold text-gray-700">
                  Custom Attributes (optional)
                </label>
                <button
                  type="button"
                  onClick={addAttributeRow}
                  className="h-8 px-3 text-xs font-semibold border border-gray-300 rounded-lg hover:bg-gray-50 inline-flex items-center gap-1"
                >
                  <FiPlus className="w-3.5 h-3.5" /> Add Attribute
                </button>
              </div>
              <p className="text-xs text-gray-500 mb-2.5">
                Use for specs like RAM (8GB, 16GB) or Pack Size. Buyers pick one value per attribute.
              </p>
              <div className="space-y-2.5">
                {(formData.variants?.attributes || []).map((attribute, index) => (
                  <div key={index} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={attribute?.name || ""}
                      onChange={(e) => updateAttributeName(index, e.target.value)}
                      placeholder="Attribute (e.g. RAM)"
                      className="sm:col-span-4 w-full h-10 px-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm"
                    />
                    <input
                      type="text"
                      value={attribute?.valuesText ?? (attribute?.values || []).join(", ")}
                      onChange={(e) => updateAttributeValues(index, e.target.value)}
                      placeholder="Values, comma separated (e.g. 8GB, 16GB)"
                      className="sm:col-span-7 w-full h-10 px-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeAttributeRow(index)}
                      className="sm:col-span-1 h-10 px-2 border border-gray-300 rounded-xl hover:bg-red-50 hover:text-red-600 text-gray-600 flex items-center justify-center"
                      aria-label="Remove attribute"
                    >
                      <FiX className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {variantCombinations.length > 0 && (
              <div className="border border-gray-200 rounded-xl p-3.5 bg-gray-50/70 space-y-3">
                <div>
                  <p className="text-xs font-bold text-gray-900">Variant Pricing, Stock &amp; Images</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Leave price blank to inherit the base selling price. Variant stocks sum into total stock when provided.
                  </p>
                </div>

                <div className="hidden md:grid md:grid-cols-12 gap-3 text-[11px] font-semibold uppercase tracking-wider text-gray-500 px-2">
                  <span className="col-span-4">Option</span>
                  <span className="col-span-3">Price (₹)</span>
                  <span className="col-span-3">Stock</span>
                  <span className="col-span-2">Photo</span>
                </div>

                <div className="space-y-2.5">
                  {variantCombinations.map((combo) => (
                    <div
                      key={combo.key}
                      className="bg-white rounded-xl border border-gray-200/90 p-3 md:p-2.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                    >
                      <p className="text-xs sm:text-sm font-semibold text-gray-900 md:col-span-4 truncate">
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
                          className="w-full h-9 px-2.5 border border-gray-300 rounded-lg focus:outline-none focus:border-gray-900 text-sm tabular-nums"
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
                          className="w-full h-9 px-2.5 border border-gray-300 rounded-lg focus:outline-none focus:border-gray-900 text-sm tabular-nums"
                          placeholder="Stock"
                        />
                      </div>

                      <div className="md:col-span-2 flex items-center gap-2">
                        <input
                          type="file"
                          accept="image/*"
                          id={`variant-image-${combo.key}`}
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
                            className="w-9 h-9 rounded-lg object-cover border border-gray-200 flex-shrink-0"
                          />
                        )}
                        <label
                          htmlFor={`variant-image-${combo.key}`}
                          className="h-9 px-3 border border-gray-300 rounded-lg text-xs font-medium text-gray-700 inline-flex items-center justify-center cursor-pointer hover:bg-gray-50 whitespace-nowrap"
                        >
                          {formData.variants?.imageMap?.[combo.key] ? "Change" : "Upload"}
                        </label>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <select
                    value={formData.variants?.defaultVariant?.size || ""}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        variants: {
                          ...prev.variants,
                          defaultVariant: {
                            ...(prev.variants?.defaultVariant || {}),
                            size: e.target.value,
                          },
                        },
                      }))
                    }
                    className="w-full h-10 px-3 border border-gray-300 rounded-xl bg-white focus:outline-none focus:border-gray-900 text-xs font-medium"
                  >
                    <option value="">Default size (optional)</option>
                    {(formData.variants?.sizes || []).map((size) => (
                      <option key={size} value={size}>{size}</option>
                    ))}
                  </select>
                  <select
                    value={formData.variants?.defaultVariant?.color || ""}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        variants: {
                          ...prev.variants,
                          defaultVariant: {
                            ...(prev.variants?.defaultVariant || {}),
                            color: e.target.value,
                          },
                        },
                      }))
                    }
                    className="w-full h-10 px-3 border border-gray-300 rounded-xl bg-white focus:outline-none focus:border-gray-900 text-xs font-medium"
                  >
                    <option value="">Default colour (optional)</option>
                    {(formData.variants?.colors || []).map((color) => (
                      <option key={color} value={color}>{color}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </section>

          {/* Card 5: Shipping */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90">
            <ProductShippingFields
              value={formData.shipping}
              onChange={(shipping) => setFormData((prev) => ({ ...prev, shipping }))}
            />
          </section>

          {/* Card 6: Product FAQs */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
              <div>
                <h2 className="text-base font-bold text-gray-900">Product FAQs</h2>
                <p className="text-xs text-gray-500">Answer common buyer questions ahead of time</p>
              </div>
              <button
                type="button"
                onClick={addFaq}
                className="h-8 px-3 text-xs font-semibold bg-gray-100 text-gray-800 rounded-lg hover:bg-gray-200 transition-colors inline-flex items-center gap-1 flex-shrink-0"
              >
                <FiPlus className="w-3.5 h-3.5" /> Add FAQ
              </button>
            </div>
            <div className="space-y-3">
              {(formData.faqs || []).map((faq, index) => (
                <div key={index} className="border border-gray-200 rounded-xl p-3.5 bg-gray-50/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-gray-700">FAQ #{index + 1}</p>
                    <button
                      type="button"
                      onClick={() => removeFaq(index)}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                  <input
                    type="text"
                    value={faq.question || ""}
                    onChange={(e) => handleFaqChange(index, "question", e.target.value)}
                    placeholder="Question"
                    className="w-full h-10 px-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm bg-white"
                  />
                  <textarea
                    value={faq.answer || ""}
                    onChange={(e) => handleFaqChange(index, "answer", e.target.value)}
                    rows={2}
                    placeholder="Answer"
                    className="w-full p-3 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm bg-white"
                  />
                </div>
              ))}
              {(formData.faqs || []).length === 0 && (
                <p className="text-xs text-gray-500 py-1">No FAQs added yet. Add helpful answers about sizing, care, or warranty.</p>
              )}
            </div>
          </section>
        </div>

        {/* Right Sidebar: Organization, Merchandising & Live Preview */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24 min-w-0">
          {/* Organization */}
          <section className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 space-y-4">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Organization</h2>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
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
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Brand
              </label>
              <AnimatedSelect
                name="brandId"
                value={formData.brandId || ""}
                onChange={handleChange}
                placeholder="Select Brand"
                options={[
                  { value: "", label: "Select Brand" },
                  ...brands
                    .filter((brand) => brand.isActive !== false)
                    .map((brand) => ({ value: String(brand.id), label: brand.name })),
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Unit / Pack Size
              </label>
              <input
                type="text"
                name="unit"
                value={formData.unit}
                onChange={handleChange}
                placeholder="e.g., Piece, 500 g, Pair"
                className="w-full h-11 px-3.5 border border-gray-300 rounded-xl focus:outline-none focus:border-gray-900 text-sm"
              />
            </div>
          </section>

          {/* Visibility & Badges */}
          <section className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 space-y-3">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Storefront Visibility</h2>
            <div className="space-y-2">
              {[
                ["isVisible", "Visible to Customers", "Show product in search and collections"],
                ["flashSale", "Flash Sale", "Highlight with Flash Deal badge"],
                ["isNewArrival", "New Arrival", "Include in Just Landed section"],
                ["isFeatured", "Featured Product", "Prioritize in featured catalog"],
              ].map(([name, label, hint]) => (
                <label
                  key={name}
                  className="flex items-start gap-3 p-2.5 rounded-xl border border-gray-200/80 hover:bg-gray-50/70 cursor-pointer transition-colors"
                >
                  <input
                    type="checkbox"
                    name={name}
                    checked={Boolean(formData[name])}
                    onChange={handleChange}
                    className="mt-0.5 w-4 h-4 text-primary-600 rounded focus:ring-primary-500 flex-shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-900">{label}</p>
                    <p className="text-[11px] text-gray-500 leading-tight mt-0.5">{hint}</p>
                  </div>
                </label>
              ))}
            </div>
          </section>

          {/* Live Card Preview */}
          <section className="hidden lg:block bg-white rounded-2xl p-4 border border-gray-200/90 space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Storefront Preview</p>
            <div className="rounded-xl border border-gray-200/80 overflow-hidden bg-white">
              <div className="aspect-[4/3] bg-gray-100 flex items-center justify-center relative overflow-hidden">
                {formData.image ? (
                  <img src={formData.image} alt="" className="w-full h-full object-cover" />
                ) : (
                  <FiShoppingBag className="w-8 h-8 text-gray-300" aria-hidden />
                )}
                {discountPct > 0 && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-semibold">
                    -{discountPct}%
                  </span>
                )}
              </div>
              <div className="p-3">
                <p className="text-sm font-semibold text-gray-900 truncate">
                  {formData.name || "Untitled product"}
                </p>
                <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                  <span className="text-sm font-bold text-gray-900">
                    {formData.price ? `₹${Number(formData.price).toLocaleString("en-IN")}` : "₹0"}
                  </span>
                  {discountPct > 0 && (
                    <span className="text-xs text-gray-400 line-through">
                      ₹{Number(formData.originalPrice).toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>
        </aside>

        {/* Bottom Action Bar */}
        <div className="lg:col-span-12 bg-white rounded-2xl p-4 border border-gray-200/90 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <p className="text-xs text-gray-500">
            {isUploadingMedia ? "Uploading images to storage..." : "Fields marked with * are required to publish."}
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate("/vendor/products/manage-products")}
              className="w-full sm:w-auto h-11 px-5 bg-gray-100 text-gray-800 rounded-xl hover:bg-gray-200 transition-colors font-semibold text-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || isUploadingMedia}
              className="w-full sm:w-auto h-11 flex items-center justify-center gap-2 px-6 bg-gray-900 hover:bg-gray-800 text-white rounded-xl transition-colors font-semibold text-sm disabled:opacity-60 disabled:cursor-not-allowed">
              <FiSave />
              {isUploadingMedia ? "Uploading Media..." : isSaving ? "Saving..." : isEdit ? "Update Product" : "Create Product"}
            </button>
          </div>
        </div>
      </form>
    </motion.div>
  );
};

export default ProductForm;

