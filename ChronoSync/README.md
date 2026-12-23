# ChronoSync

ChronoSync is a browser-based tool that aligns photographs of the same location taken at different times and composes them into a pixel-aligned collage.

It lets you:

- load any number of photos of the same scene,
- choose a reference frame that all others are warped to,
- reorder the photos with the arrows of their cards or by dragging them,
- compose the aligned photos as a cascade (by default side by side for portrait photos and stacked for landscape ones), a grid, or a composite of stripes, blocks, or radial sectors,
- trim the black borders, and fill the zones without data of a composite with another photo that covers them,
- add a date label to each photo, read from the EXIF metadata and editable,
- apply per-photo and global color adjustments,
- download the final PNG.

## How it works

Aligning photos across time is harder than aligning photos of the same scene taken at once. Vegetation changes between seasons, lighting shifts, and shadows move. ChronoSync uses feature detectors that describe geometry rather than appearance.

### Feature detection

Features are detected with ORB (Oriented FAST and Rotated BRIEF), a fast corner detector with binary descriptors. It responds to edges and corners rather than color or texture, which makes it robust to seasonal foliage changes, snow cover, or lighting differences. ORB is enough for easy pairs. In **hard pairs**, so much of the scene has changed (new foliage covering structure, a very different season) that most of its matches are wrong. For these pairs, ChronoSync also uses **SIFT** (Scale-Invariant Feature Transform), a slower but much more distinctive detector.

### Feature matching and warp estimation

Each point of a photo is matched with the most similar point of the reference, and only mutual matches are kept. The two points of a match must also have a similar size and orientation. In photos taken years apart, this leaves out most of the wrong matches and hardly any of the right ones.

The warp is a **similarity transformation** (translation, rotation, and uniform scale). Every two matches propose one, and all the matches vote for it. No random sampling is involved, so the same photos always give the same result. The votes count *places* rather than points: many matches on a single object, such as a lamppost, say little about the rotation of the photo, so they count as one.

In hard pairs, several warps get a similar support, and the most voted one can be wrong. ChronoSync then searches again around each of the best 25 of each detector: a point of the photo is compared only with the points of the reference near where the warp takes it. The right warp finds many more matches this way, which also correct it.

Starting with the best supported warp, ChronoSync uses the first one that makes the photo correlate better with the reference than the untouched photo does (on a low-pass image). If there is none, the photo is left as it is: on pairs that are already nearly aligned, a bad warp is worse than no warp.

ChronoSync uses neither affine nor projective transformations. With so few points, their extra freedom fits the parts of the scene that changed and **twists** straight structures. No global 2D transform can fully correct parallax either: when the camera moves, near and far objects (such as a lamppost and a distant windmill) shift by different amounts, and a residual mismatch remains.

### Alignment and collage

Each image is warped to the reference coordinate frame at full resolution. By default, all images are cropped to the largest rectangle that every warped image covers, so every panel in the collage shows exactly the same scene extent without black borders. With this option off, the whole reference frame is kept, and black areas may appear where an image does not reach.

The page shows a reduced version of the collage, so that the options respond at once. The downloaded file has the full resolution.

### Processing model

All computation runs in the browser using [Pyodide](https://pyodide.org/), a WebAssembly port of CPython with NumPy, Pillow, and scikit-image. Nothing is uploaded.

The alignment is in [`py/align.py`](py/align.py). It also runs in any Python with NumPy, Pillow, and scikit-image, so it can be tested outside the browser.

## Web version

- https://enheragu.github.io/image-tools/ChronoSync/

---

Author: [Enrique Heredia-Aguado](https://enheragu.github.io/)
