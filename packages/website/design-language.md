# Talk to Jesus: website design

The idea is a chapel window. Jesus stands in the middle pane, the visitor speaks on the left, and his words answer on the right.

## Colours

All colours are variables in `src/styles/global.css`. Use the variables in pages and components. The logo, icons, share image, `theme-color` and `site.webmanifest` hold copies of the values.

- `blue`: links, buttons, the answer pane
- `lemon`: the main button on blue, the closing section
- `green`: small areas of glass
- `sky`: quiet sections and Bible quotes
- `wall`: page background
- `ink`: text, dark sections and the lead between panes
- `soft`: longer text

## Type

- Texturina for headings, names and Bible verses
- Atkinson Hyperlegible Next for everything else

Both are in `public/fonts`.

## Shapes

- Pictures sit in an arched window with an `ink` border.
- Things that people say have a speech bubble shape: round corners, except bottom left.
- The logo is a speech bubble with a cross (`src/components/Mark.astro`). On a dark background the bubble is `lemon` and the cross is `ink`.

## Words

Use short, plain sentences. Say that an AI answers. Do not claim user numbers, security levels or features that are not true today.
