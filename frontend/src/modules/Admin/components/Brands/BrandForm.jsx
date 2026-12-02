import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { FiX, FiSave, FiUpload } from "react-icons/fi";
import { motion, AnimatePresence } from "framer-motion";
import { useBrandStore } from "../../../../shared/store/brandStore";
import toast from "react-hot-toast";
import Button from "../Button";
import { uploadAdminImage } from "../../services/adminService";

const BrandForm = ({ brand, onClose, onSave }) => {
  const location = useLocation();
  const isAppRoute = location.pathname.startsWith("/app");
  const { createBrand, updateBrand } = useBrandStore();
  const isEdit = !!brand;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  const [formData, setFormData] = useState({
    name: "",
    logo: "",
    description: "",
    isActive: true,
  });
  // What the form held when it opened, to warn before throwing edits away.
  const baselineRef = useRef(null);
  useEffect(() => {
    if (baselineRef.current === null) baselineRef.current = JSON.stringify(formData);
  }, [formData]);

  useEffect(() => {
    if (brand) {
      setFormData({
        name: brand.name || "",
        logo: brand.logo || "",
        description: brand.description || "",
        isActive: brand.isActive !== undefined ? brand.isActive : true,
      });
      baselineRef.current = null;
    }
  }, [brand]);

  const requestClose = () => {
    if (isSubmitting) return;
    const dirty = baselineRef.current !== null && JSON.stringify(formData) !== baselineRef.current;
    if (dirty && !window.confirm("Discard your changes to this brand?")) return;
    onClose();
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData({
      ...formData,
      [name]: type === "checkbox" ? checked : value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!String(formData.name || "").trim()) {
      toast.error("Brand name is required");
      return;
    }
    if (isUploadingLogo) {
      toast.error("Wait for the logo to finish uploading");
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const payload = {
        name: String(formData.name || "").trim(),
        description: String(formData.description || "").trim(),
        logo: formData.logo || "",
        isActive: formData.isActive,
      };
      if (isEdit) {
        await updateBrand(brand.id, payload);
      } else {
        await createBrand(payload);
      }
      baselineRef.current = JSON.stringify(formData);
      onSave?.();
      onClose();
    } catch (error) {
      // Error handled in store
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type?.startsWith("image/")) {
      toast.error("Please select a valid image file");
      e.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo must be under 2 MB");
      e.target.value = "";
      return;
    }

    setIsUploadingLogo(true);
    try {
      const response = await uploadAdminImage(file, "brands");
      const logoUrl = response?.data?.url;
      if (!logoUrl) {
        toast.error("Logo upload failed");
        return;
      }
      setFormData((prev) => ({ ...prev, logo: logoUrl }));
      toast.success("Logo uploaded");
    } catch (error) {
      // Error toast handled by api interceptor
    } finally {
      setIsUploadingLogo(false);
      e.target.value = "";
    }
  };

  return (
    <AnimatePresence>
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
          className={`fixed inset-0 z-[10000] flex ${
            isAppRoute ? "items-start pt-[10px]" : "items-end"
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
            className={`bg-white ${
              isAppRoute ? "rounded-b-3xl" : "rounded-t-3xl"
            } sm:rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto scrollbar-admin pointer-events-auto`}
            style={{ willChange: "transform" }}>
            <div className="sticky top-0 bg-white border-b border-gray-200 p-6 flex items-center justify-between z-10">
              <h2 className="text-2xl font-bold text-gray-800">
                {isEdit ? "Edit Brand" : "Create Brand"}
              </h2>
              <Button
                type="button"
                onClick={requestClose}
                variant="icon"
                icon={FiX}
                aria-label="Close"
                className="text-gray-600"
              />
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              {/* Basic Information */}
              <div>
                <h3 className="text-lg font-bold text-gray-800 mb-4">
                  Basic Information
                </h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Brand Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      required
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                      placeholder="e.g., Nike, Adidas"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Description
                    </label>
                    <textarea
                      name="description"
                      value={formData.description}
                      onChange={handleChange}
                      rows={3}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                      placeholder="Brand description..."
                    />
                  </div>

                </div>
              </div>

              {/* Logo */}
              <div>
                <h3 className="text-lg font-bold text-gray-800 mb-4">
                  Brand Logo
                </h3>
                <div className="flex items-center gap-4">
                  <div className="w-24 h-24 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                    {formData.logo ? (
                      <img
                        src={formData.logo}
                        alt="Logo preview"
                        className="w-full h-full object-contain p-2"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    ) : (
                      <span className="text-2xl font-semibold text-gray-400">
                        {(formData.name || "?").charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className={`inline-flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors text-sm font-semibold ${isUploadingLogo ? "opacity-60 cursor-wait" : "cursor-pointer"}`}>
                      <FiUpload />
                      {isUploadingLogo ? "Uploading…" : formData.logo ? "Change logo" : "Upload logo"}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                        disabled={isUploadingLogo}
                      />
                    </label>
                    {formData.logo && !isUploadingLogo && (
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, logo: "" }))}
                        className="block text-xs text-red-600 hover:underline"
                      >
                        Remove logo
                      </button>
                    )}
                    <p className="text-xs text-gray-500">PNG or JPG, under 2 MB. A square logo on a plain background looks best.</p>
                  </div>
                </div>
              </div>

              {/* Settings */}
              <div>
                <h3 className="text-lg font-bold text-gray-800 mb-4">
                  Settings
                </h3>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="isActive"
                    checked={formData.isActive}
                    onChange={handleChange}
                    className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                  />
                  <span className="text-sm font-semibold text-gray-700">
                    Active
                  </span>
                </label>
                <p className="text-xs text-gray-500 mt-1 ml-6">
                  Inactive brands and their products are hidden from the store.
                </p>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-4 pt-4 border-t border-gray-200">
                <Button type="button" onClick={requestClose} variant="secondary" disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  icon={FiSave}
                  disabled={isSubmitting || isUploadingLogo}>
                  {isSubmitting ? "Saving…" : isEdit ? "Update Brand" : "Create Brand"}
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      </>
    </AnimatePresence>
  );
};

export default BrandForm;
