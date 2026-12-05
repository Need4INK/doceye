# Real test photos

These photos are scored against the generated reference pages, so they must be
photos of the printed test pages.

## How to make them

1. Print `dataset/print/doceye-test-pages.pdf` at **100% / actual size** (turn off
   "fit to page"). Page 7 is a receipt (80 x 200 mm): cut it out along its edge.
2. Photograph each page with the iPhone's own Camera app, in a few situations:
   - on a dark table, good light, slightly angled;
   - at a steep angle (about 30 degrees);
   - next to a window or under one lamp, so light is uneven;
   - with your hand or phone casting a shadow across part of the page;
   - on a white or light table (hard for page detection);
   - in dim evening light.
   Keep the whole page in the frame. Folded or slightly curled paper is welcome.
3. Name each photo `<page-id>__<what>.jpg`, for example
   `p01-clean__window-light.jpg`. Page ids are `p01-clean`, `p02-dense`,
   `p03-faded`, `p04-table`, `p05-color`, `p06-photo`, `p07-receipt`.
   HEIC photos must be exported as JPEG ("Most Compatible" camera format, or share
   to Files as JPEG).
4. Put them in this folder and run `npm run bench`.

Real photos have no known true corners, so their corner error is not scored;
everything else is.
