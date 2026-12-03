import { useState, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import { X, Check } from 'lucide-react';
import { motion } from 'framer-motion';

// Helper to get cropped image
const createImage = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', (error) => reject(error));
    image.setAttribute('crossOrigin', 'anonymous');
    image.src = url;
  });

async function getCroppedImg(imageSrc, pixelCrop) {
  const image = await createImage(imageSrc);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) return null;

  canvas.width = pixelCrop.width;
  canvas.height = pixelCrop.height;

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    pixelCrop.width,
    pixelCrop.height
  );

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        console.error('Canvas is empty');
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, 'image/jpeg');
  });
}

export const ImageCropperModal = ({ isOpen, imageSrc, aspect, onCropDone, onCancel }) => {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);

  const onCropComplete = useCallback((croppedArea, croppedAreaPixels) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const handleDone = async () => {
    if (!imageSrc || !croppedAreaPixels) return;
    try {
      const croppedImage = await getCroppedImg(imageSrc, croppedAreaPixels);
      onCropDone(croppedImage);
    } catch (e) {
      console.error(e);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center p-4 overflow-y-auto">
      {/* Backdrop */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-[#0a0f13]/80 backdrop-blur-sm"
        onClick={onCancel}
      />
      
      {/* Modal Container - Windows Style (Sharp, Minimal) */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        className="relative my-auto w-[90vw] sm:w-[500px] bg-[#1b2024] border border-[#3e4850] shadow-2xl flex flex-col rounded-sm overflow-hidden"
      >
        {/* Simple Header */}
        <div className="px-4 py-2 bg-[#13171a] flex items-center justify-between border-b border-[#3e4850]">
          <h3 className="text-xs font-semibold text-[#dee3e9] uppercase tracking-wider">Crop Image</h3>
          <button 
            onClick={onCancel} 
            className="w-6 h-6 flex items-center justify-center text-[#88929b] hover:text-white hover:bg-red-500/80 transition-colors rounded-sm"
          >
            <X size={14} />
          </button>
        </div>

        {/* Cropper Area */}
        <div className="relative w-full h-[350px] bg-[#0a0f13]">
          {imageSrc && (
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              onCropChange={setCrop}
              onCropComplete={onCropComplete}
              onZoomChange={setZoom}
              showGrid={false}
            />
          )}
        </div>

        {/* Simple Footer */}
        <div className="px-4 py-3 bg-[#13171a] border-t border-[#3e4850] flex items-center justify-end gap-2">
          <button 
            onClick={onCancel}
            className="px-4 py-1.5 text-xs font-semibold text-[#dee3e9] bg-transparent border border-[#3e4850] hover:bg-white/5 transition-colors rounded-sm"
          >
            Cancel
          </button>
          <button 
            onClick={handleDone}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#0ea5e9] hover:bg-[#0284c7] border border-[#0ea5e9] transition-colors rounded-sm flex items-center gap-1"
          >
            <Check size={14} /> Confirm
          </button>
        </div>
      </motion.div>
    </div>
  );
};
