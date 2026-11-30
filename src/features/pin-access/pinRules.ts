/** Mirrors the server rule: 4 to 8 digits; new PINs cannot be one repeated digit or a straight sequence. */
export function isValidPinFormat(pin: string) {
  return /^[0-9]{4,8}$/.test(pin);
}

export function isWeakPin(pin: string) {
  return /^([0-9])\1+$/.test(pin) || "01234567890123456789".includes(pin) || "98765432109876543210".includes(pin);
}
