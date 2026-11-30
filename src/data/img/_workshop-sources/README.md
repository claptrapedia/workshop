# _workshop-sources

Temporary source images, gathered by the Claptrapedia workshop. This is not site art.

When a page is fetched in the workshop, an AI agent looks at the pictures on it and keeps the ones that show that entry (an item, enemy, place and so on). They are saved here as PNG for vetting in the workshop UI and for feeding into the art tool that draws the real images.

Layout: `<type>/<subtype>/<slug>.png`, for example:

```
weapons/smg/hellfire.png
enemies/bandit/bone-head.png
enemies/bandit/bone-head-2.png
locations/arid-badlands.png
```

A second or later picture of the same entry gets `-2`, `-3` and so on.

- Everything in this folder except this README is ignored by git.
- The trash can on an image in the workshop deletes the file here and remembers the picture, so a later fetch does not bring it back.
- Reset app in the workshop's Settings empties this folder, except this README.
- The workshop's card-art lookup skips this folder: nothing here is ever used as a row's image.
