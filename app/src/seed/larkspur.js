/*
 * Sample bugs for the CLOCK demo space: "Larkspur Outfitters web shop (Conformance Clock sample)".
 * Larkspur Outfitters is a made-up shop. Every bug below is constructed, labelled "sample",
 * and modelled on a real public bug report (cited in `modelledOn`) so the wording reads
 * like a real team's backlog. None of them names its WCAG criterion: a person confirms it,
 * with AI suggestions if the site has AI turned on.
 */
export const SAMPLE_BUGS = [
  {
    summary: 'Checkout: card expiry month and year are announced as two unlabeled text boxes',
    journey: 'checkout',
    // The sample says an audit found this 20 days ago, so once confirmed (Level A, 14 days) it is overdue.
    foundDaysAgo: 20,
    description: 'On the payment step, a screen reader user hears "edit text, edit text" for the expiry fields. The visible "Expiry" label is a plain span, not tied to either input, and the two inputs have no group name.\n\nSteps: open checkout with NVDA, tab to the card details, listen to the expiry fields.\n\nExpected: "Expiry month, edit text" and "Expiry year, edit text" inside a group named "Card expiry".',
    modelledOn: 'https://github.com/topcoder-platform/community-app/issues/2789',
  },
  {
    summary: 'Checkout: "Place order" button text fails contrast on the sale banner theme',
    journey: 'checkout',
    description: 'With the holiday theme on, the Place order button shows white text (#FFFFFF) on light coral (#F08A7E). Measured contrast is 2.6:1. Customers with low vision report they cannot read the button.\n\nExpected: at least 4.5:1 for the button label.',
    modelledOn: 'https://github.com/topcoder-platform/community-app/issues/2743',
  },
  {
    summary: 'Sign in: focus is not visible on the password field and the Show password toggle',
    journey: 'sign-in',
    description: 'Keyboard users tabbing through the sign-in form cannot see where focus is once it reaches the password field: the outline is removed by a CSS reset and no replacement style is set.\n\nSteps: open /signin, press Tab three times.',
    modelledOn: 'https://github.com/carbon-design-system/carbon/issues/9776',
  },
  {
    summary: 'Sign in: one-time code input traps the keyboard',
    journey: 'sign-in',
    // Found 10 days ago: once confirmed (Level A, 14 days) it is due within a week.
    foundDaysAgo: 10,
    description: 'In the six-box one-time code input, pressing Tab inside the last box moves focus back to the first box. Shift+Tab does the same. The only way out is the mouse.\n\nExpected: Tab leaves the code input and reaches "Verify".',
    modelledOn: 'https://github.com/primefaces/primefaces/issues/7815',
  },
  {
    summary: 'Payment: card errors are shown only as a red border',
    journey: 'payment',
    description: 'When a card number is invalid, the only signal is the input border turning red. There is no text and nothing is announced. Colour-blind customers and screen reader users do not know what went wrong.',
    modelledOn: 'https://github.com/eBay/mindpatterns/issues/19',
  },
  {
    summary: 'Product page: Add to wishlist heart icon button has no accessible name',
    journey: 'product-page',
    description: 'The heart button next to the price is an icon-only button. VoiceOver announces "button" with no name.\n\nExpected: "Add to wishlist" (and "Remove from wishlist" when pressed).',
    modelledOn: 'https://github.com/ParabolInc/parabol/issues/5260',
  },
  {
    summary: 'Product page: size guide tooltip appears only on mouse hover',
    journey: 'product-page',
    description: 'The size guide opens as a tooltip when the mouse hovers over "Size guide". Keyboard focus on the link does not open it, and it cannot be dismissed without moving the pointer.',
    modelledOn: 'https://github.com/thepassle/generic-components/issues/4',
  },
  {
    summary: 'Product page: product photos have no text alternative',
    journey: 'product-page',
    description: 'Gallery images use the file name as their only alternative, so screen readers read "IMG_4471 dot jpg". Colour and pattern are shown only in the photos.',
    modelledOn: 'https://github.com/Esri/calcite-design-system/issues/5613',
  },
  {
    summary: 'Search: filters panel cannot be opened with the keyboard',
    journey: 'search',
    description: 'The "Filters" control on search results is a div with a click handler. It is not focusable and does not respond to Enter or Space.',
    modelledOn: 'https://github.com/carbon-design-system/carbon-components-angular/issues/2120',
  },
  {
    summary: 'Cart: focus jumps to the top of the page after removing an item',
    journey: 'cart',
    description: 'After pressing "Remove" on a cart line, the page re-renders and focus goes back to the start of the page. Keyboard users have to tab through the header again to reach the cart.',
    modelledOn: 'https://github.com/vaadin/web-components/issues/137',
  },
  {
    summary: 'Order history: "Details" links all have the same text',
    journey: 'account',
    description: 'Each order row ends with a link that just says "Details". In a screen reader links list there are 20 identical "Details" links with no way to tell them apart.',
    modelledOn: 'https://github.com/devilry/devilry-django/issues/1205',
  },
  {
    summary: 'Store finder: "Added to your list" message is not announced',
    journey: 'other',
    description: 'Saving a store shows a short "Added to your list" message near the button. It is not in a live region, so screen reader users get no confirmation.',
    modelledOn: 'https://github.com/videojs/video.js/issues/7843',
  },
];

/** The demo's own bring-your-own-data preset, built from the same sample bugs. */
export const toCsvRow = (cells) => cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
