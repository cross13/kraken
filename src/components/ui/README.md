# components/ui — affectUI (MIT)

These files are the free, MIT-licensed components of [affectUI](https://github.com/flohoeller/affectui)
(clean style), copied **unmodified**. Licence: `LICENSE-affectui.txt`.

Rules (theirs, and Octo's):

- **Never edit a file here** and never restyle one from outside. Change content and props.
- Colour, font and radius come from the `--aui-*` tokens, mapped once to Octo's theme tokens in
  `src/styles.css` (search "affectUI design tokens"), so every item follows the six palettes.
- Their built-in dark rules key on a `.dark` class; `stores/theme.ts` sets it for Octo's dark palettes.
- Each file injects its own CSS through React 19's `<style href precedence>`.
- Only the free items live here. Pro items are paid and their source is not ours to reconstruct.
- To add one: copy `components/<slug>-clean.tsx` from the repository above, then use it.
