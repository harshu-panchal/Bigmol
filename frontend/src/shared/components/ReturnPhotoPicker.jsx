import { useEffect, useMemo } from 'react';
import { FiCamera, FiX } from 'react-icons/fi';

export const MAX_RETURN_PHOTOS = 6;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Required photos of the item for a return request. Holds File objects; the caller uploads them on submit.
 */
const ReturnPhotoPicker = ({ files, onChange, onError }) => {
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const addFiles = (event) => {
    const picked = Array.from(event.target.files || []);
    event.target.value = '';
    const valid = picked.filter((f) => ACCEPTED.includes(f.type) && f.size <= MAX_BYTES);
    if (valid.length < picked.length) onError?.('Use JPG, PNG or WEBP photos under 5 MB.');
    const next = [...files, ...valid];
    if (next.length > MAX_RETURN_PHOTOS) onError?.(`You can add up to ${MAX_RETURN_PHOTOS} photos.`);
    onChange(next.slice(0, MAX_RETURN_PHOTOS));
  };

  return (
    <div>
      <p className="text-sm font-semibold text-gray-700">
        Photos of the item <span className="text-red-500">*</span>
      </p>
      <p className="text-xs text-gray-500 mb-2">
        Show the product, any damage, and the label or packaging. The seller checks these before approving.
      </p>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {previews.map((url, i) => (
          <div key={url} className="relative aspect-square rounded-lg overflow-hidden border border-gray-200 bg-gray-50">
            <img src={url} alt={`Return photo ${i + 1}`} className="w-full h-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(files.filter((_, idx) => idx !== i))}
              aria-label={`Remove photo ${i + 1}`}
              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center"
            >
              <FiX className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        {files.length < MAX_RETURN_PHOTOS && (
          <label className="aspect-square rounded-lg border-2 border-dashed border-gray-300 hover:border-gray-500 flex flex-col items-center justify-center gap-1 text-gray-500 cursor-pointer text-xs">
            <FiCamera className="w-5 h-5" />
            Add photo
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addFiles} className="sr-only" />
          </label>
        )}
      </div>
    </div>
  );
};

export default ReturnPhotoPicker;
