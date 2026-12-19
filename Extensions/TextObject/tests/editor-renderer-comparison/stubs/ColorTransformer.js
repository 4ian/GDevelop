export const rgbStringToHexNumber = (rgbString) => {
  const [r, g, b] = rgbString
    .split(';')
    .map((value) => parseInt(value, 10) || 0);
  return (r << 16) | (g << 8) | b;
};
