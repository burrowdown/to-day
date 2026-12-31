# Color palettes

The palettes tried for the app, ready to paste. [src/index.css](./src/index.css) has the one in use.

## Switching

1. In `src/index.css`, replace the matching lines in `:root` with the **Light** block, and the ones inside `@media (prefers-color-scheme: dark)` with the **Dark** block. Leave `--radius` and `--tone` alone.
2. Update "Colors and type" in [planning.md](./planning.md), and which palette is marked "In use" here.

To mix palettes, take single values. `--accent` is the main buttons, the All tab and selected choices in the form. For plain cards in any palette, set all three `--*-tint` values to the same color.

If you change a color, check that text on it is still readable: `--on-tone` has to show up on `--accent` and all three category colors, and `--fg`, `--muted` and `--bad` on the tints. Every palette here has a contrast of at least 4.5:1 for text.

## Charcoal

In use. Neutral charcoal or off-white, with plain cards. The main buttons are the opposite shade, and only the categories have color: Brain sky blue, Body green, Fun yellow.

**Light**

```css
--fg: #1c1c1e;
--muted: #5c5c63;
--bg: #f6f6f4;
--line: #d9d9d6;
--button: #e3e3e0;
--bad: #b3261e;
--accent: #2b2b2f;
--brain: #0a6a96;
--brain-tint: #ffffff;
--body: #3c7414;
--body-tint: #ffffff;
--fun: #8f5c00;
--fun-tint: #ffffff;
--on-tone: #ffffff;
```

**Dark**

```css
--fg: #f2f2f0;
--muted: #a8a8ad;
--bg: #171719;
--line: #3a3a3e;
--button: #343438;
--bad: #ff8a80;
--accent: #f2f2f0;
--brain: #5cc8f5;
--brain-tint: #232326;
--body: #95d95f;
--body-tint: #232326;
--fun: #ffc940;
--fun-tint: #232326;
--on-tone: #171719;
```

## Lagoon

Deep teal background and aqua buttons. Brain is periwinkle, Body lime, Fun pink. Cards are tinted by category. The most colorful of the four.

**Light**

```css
--fg: #122a2c;
--muted: #4c6466;
--bg: #f3f8f7;
--line: #cbdcda;
--button: #dcebe8;
--bad: #b3261e;
--accent: #0b6e68;
--brain: #4453b8;
--brain-tint: #e3e8ff;
--body: #4a6d0c;
--body-tint: #e6f2c8;
--fun: #a8326f;
--fun-tint: #ffe1ef;
--on-tone: #ffffff;
```

**Dark**

```css
--fg: #e9f3f1;
--muted: #9db5b3;
--bg: #0e1a1c;
--line: #2c4245;
--button: #22363a;
--bad: #ff8a80;
--accent: #4fd6c4;
--brain: #a5b6ff;
--brain-tint: #1c2744;
--body: #b9dd6c;
--body-tint: #233016;
--fun: #ff9fcb;
--fun-tint: #3a1e30;
--on-tone: #0e1a1c;
```

## Honey

Warm brown-black or cream, with gold buttons. Brain is teal, Body olive green, Fun lilac. Cards are tinted by category.

**Light**

```css
--fg: #2a231b;
--muted: #6a5d4f;
--bg: #faf5ea;
--line: #e2d6c1;
--button: #ece2cf;
--bad: #b3261e;
--accent: #8a5a00;
--brain: #0b6b69;
--brain-tint: #d5eeea;
--body: #556b0b;
--body-tint: #e8efc4;
--fun: #7d449c;
--fun-tint: #f0e0f7;
--on-tone: #ffffff;
```

**Dark**

```css
--fg: #f5ede0;
--muted: #b8ab9a;
--bg: #1b1815;
--line: #443c33;
--button: #38322b;
--bad: #ff8a80;
--accent: #f4c152;
--brain: #5fcfc4;
--brain-tint: #19312f;
--body: #bfd165;
--body-tint: #2b2f18;
--fun: #d6a5f0;
--fun-tint: #33253c;
--on-tone: #1b1815;
```

## Violet

The first version. Violet buttons on a violet-black background. Brain is blue, Body green, Fun orange. Cards are tinted by category, which looked muddy in dark mode, especially Fun.

**Light**

```css
--fg: #1d1a2b;
--muted: #5f5a72;
--bg: #faf9fd;
--line: #dcd8e8;
--button: #e8e6ef;
--bad: #b3261e;
--accent: #5b3fd1;
--brain: #1f5fc4;
--brain-tint: #e0ecff;
--body: #0b7350;
--body-tint: #dcf5ea;
--fun: #b85000;
--fun-tint: #ffe9d3;
--on-tone: #ffffff;
```

**Dark**

```css
--fg: #f0eef7;
--muted: #aea9c0;
--bg: #15131d;
--line: #3a3550;
--button: #302e39;
--bad: #ff8a80;
--accent: #b3a1ff;
--brain: #86b6ff;
--brain-tint: #1a2b47;
--body: #5fd6a7;
--body-tint: #17332a;
--fun: #ffb066;
--fun-tint: #3b2818;
--on-tone: #15131d;
```
