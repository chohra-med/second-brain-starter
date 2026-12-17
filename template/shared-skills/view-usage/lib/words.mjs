// One helper for every count written into text: the number with its noun in the right form.
export const count = (n, one, many = `${one}s`) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
