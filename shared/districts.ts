// The 25 administrative districts of Sri Lanka. Client-safe: used by address forms and by the
// database enum `lk_district`, so a form value is always a valid stored value.

export const SRI_LANKA_DISTRICTS = [
  "Ampara",
  "Anuradhapura",
  "Badulla",
  "Batticaloa",
  "Colombo",
  "Galle",
  "Gampaha",
  "Hambantota",
  "Jaffna",
  "Kalutara",
  "Kandy",
  "Kegalle",
  "Kilinochchi",
  "Kurunegala",
  "Mannar",
  "Matale",
  "Matara",
  "Monaragala",
  "Mullaitivu",
  "Nuwara Eliya",
  "Polonnaruwa",
  "Puttalam",
  "Ratnapura",
  "Trincomalee",
  "Vavuniya",
] as const;

export type District = (typeof SRI_LANKA_DISTRICTS)[number];

export function isDistrict(value: string): value is District {
  return (SRI_LANKA_DISTRICTS as readonly string[]).includes(value);
}
