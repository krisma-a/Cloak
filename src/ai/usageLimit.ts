// How many of the newest usage records the /usage page loads. Pure, so the page can say when the cap was hit
// (usageStore.ts imports Firebase and the page must not need it just to know this number).
export const LOAD_LIMIT = 2000
