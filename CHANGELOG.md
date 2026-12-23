# Changelog

All notable changes to this project are documented in this file. The format follows the spirit of
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/): an `[Unreleased]` section plus
versioned, dated entries in reverse-chronological order (SemVer), with changes listed as
flat bullets prefixed by type or tool (`Bugfix:`, `Feature:`, `ChronoSync:`, …) rather than grouped
into Added/Changed/Fixed sections. Each release links to its git tag. The versions before this file
existed were reconstructed from the git history.

Versioning note: minor releases mark visible feature jumps; patch releases cover bugfixes and
maintenance updates, including text and style polish that does not change behavior.

## [Unreleased]
- UI: the icons, the cards of the landing page, and the preview images have the same colors as the pages.

## [0.5.0](https://github.com/enheragu/image-tools/releases/tag/v0.5.0) - 2026-12-23
- Feature: ChronoSync gives always the same alignment, and aligns more pairs of photos in which much of the scene has changed. The search was random before, so the same photos could align well one time and badly the next.
- Feature: ChronoSync names the photos that could not be aligned. Before, it counted them as aligned.
- Feature: the photos of ChronoSync keep their alignment when they are reordered, when another one is added or removed, and when a previous reference is chosen again.
- Feature: in ChronoSync, the adjustments of a photo can be undone with a button, and the white edges between the zones of a composite can be turned off.
- Change: the color sliders of ChronoSync work like those of HarrisShutter, so the same position gives another result than before: contrast is softer, and temperature and tint are stronger.
- Change: choosing a channel that another photo of HarrisShutter already has swaps them, instead of ending in an error.
- Performance: both tools work on the page with a reduced version of the photos, so the collage follows the sliders about 20 times faster and HarrisShutter no longer freezes with large photos. The downloaded files keep the full size.
- Performance: ChronoSync loads Python with the first photo instead of on every visit, and the example photos of HarrisShutter are about nine times lighter.
- UI: both tools use the same pieces of the shared theme (photo cards, file box, sliders, color window, picture viewer, notices), so they look and behave alike, also on phones, with the keyboard, and in the dark theme.
- UI: each photo of ChronoSync is a card where its reference role, its date label, and its place in the collage are chosen. The options sit next to the collage, only those that affect the chosen layout are shown, and the matched points start hidden.
- UI: both tools have the box to support the project and a short form to report a problem, and the landing page and ChronoSync have their own preview image.
- Bugfix: HarrisShutter failed when loading a photo of your own and showed none of its messages, because of an error introduced in June.
- Bugfix: the button to enlarge the output of HarrisShutter did nothing. It now opens the viewer, where the output follows the three photos.
- Bugfix: an example photo removed from HarrisShutter came back when the mode changed. Its place now stays empty.
- Bugfix: ChronoSync ignored files that it could not read, and neither tool said when the output was too large to be created. Both now say so.
- Bugfix: some changes to the date labels of ChronoSync did not reach the collage, and long file names made the page wider than a phone.
- Bugfix: parts of the Spanish version of both tools and the landing page were still in English.
- Bugfix: search engines and social networks took both tools for the landing page, because of a wrong address in their metadata.
- Docs: clearer texts in the landing page and both tools, a README that explains how ChronoSync aligns the photos, and another for the whole collection.

## [0.4.2](https://github.com/enheragu/image-tools/releases/tag/v0.4.2) - 2026-10-26
- Bugfix: the landing page was blank in production after the July theme refactor, because its engine was loaded from a path that does not exist on the published site. It now loads through the shared theme.

## [0.4.1](https://github.com/enheragu/image-tools/releases/tag/v0.4.1) - 2026-07-24
- Refactor: the landing page and its styles come from the shared theme, removing duplicated code.

## [0.4.0](https://github.com/enheragu/image-tools/releases/tag/v0.4.0) - 2026-06-25
- ChronoSync: more robust alignment of photos taken years apart. When no alignment improves the match, the photo is kept unaligned instead of distorted.
- ChronoSync: new output layouts (cascade, grid, and composite with stripes, blocks, or radial sectors), photo reordering, black-border trimming, gap filling, and configurable date labels.
- UI: styles that pointed to classes missing from the theme now use the theme ones.

## [0.3.0](https://github.com/enheragu/image-tools/releases/tag/v0.3.0) - 2026-06-08
- Feature: the repository becomes a collection of image tools with a landing page, and Harris Shutter moves to its own page.
- Feature: new ChronoSync tool, which aligns photos of the same scene taken at different times, in the browser with Pyodide.
- Refactor: both tools use the shared color picker and file drop zone of the theme.

## [0.2.1](https://github.com/enheragu/image-tools/releases/tag/v0.2.1) - 2026-05-29
- Cleanup: removed deprecated fallback styles.
- UI: og-image for the light theme.

## [0.2.0](https://github.com/enheragu/image-tools/releases/tag/v0.2.0) - 2026-03-22
- UI: Harris Shutter adopts the shared tool theme (layout, light and dark themes, language switch), with a new favicon and og-images.

## [0.1.0](https://github.com/enheragu/image-tools/releases/tag/v0.1.0) - 2026-03-16
- First version: Harris Shutter, which fuses three images into one by mapping each to an RGB or CYM channel, in English and Spanish, with metadata for search engines.
