BEGIN;

-- Add crop/focus metadata columns to product_images table
-- These columns store the user's crop/focus selection for product images
ALTER TABLE public.product_images
  ADD COLUMN IF NOT EXISTS crop_x numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS crop_y numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS crop_scale numeric DEFAULT 1,
  ADD COLUMN IF NOT EXISTS crop_rotation smallint DEFAULT 0;

-- Add comments for documentation
COMMENT ON COLUMN public.product_images.crop_x IS 'Horizontal focal point offset (-1 to 1, relative to image center)';
COMMENT ON COLUMN public.product_images.crop_y IS 'Vertical focal point offset (-1 to 1, relative to image center)';
COMMENT ON COLUMN public.product_images.crop_scale IS 'Zoom scale factor (0.5 to 5.0, 1.0 = fit)';
COMMENT ON COLUMN public.product_images.crop_rotation IS 'Rotation in degrees (0, 90, 180, 270)';

COMMIT;