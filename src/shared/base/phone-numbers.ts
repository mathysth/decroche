/**
 * Phone numbers by country. A number entered in national format is read in the establishment's country: “06 12 34 56
 * 78” is French for a studio in France, “079 123 45 67” Swiss for a studio in Switzerland, “(514) 555-0123” North
 * American for a studio in Canada or the United States. A number already in international form (“+41 79…”, “0041 79…”)
 * stays as is.
 */
import { COUNTRIES, DEFAULT_COUNTRY, type CountryCode } from './countries.js';

/** Separators tolerated in input: spaces, dots, hyphens, parentheses */
const SEPARATORS = /[\s.()-]/g;

/**
 * National number of a country → part after the dialling code (null if the input doesn't have the country's national
 * form)
 */
const NATIONAL_NUMBER: Record<CountryCode, (digits: string) => string | null> = {
  // 0 + 9 digits: “06 12 34 56 78” → 612345678
  FR: (digits) => (/^0\d{9}$/.test(digits) ? digits.slice(1) : null),
  // 0 + 9 digits too: “079 123 45 67” → 791234567
  CH: (digits) => (/^0\d{9}$/.test(digits) ? digits.slice(1) : null),
  // North American plan: 10 digits, with or without a leading 1 (“1 514 555 0123”)
  CA: nanpNational,
  US: nanpNational,
};

function nanpNational(digits: string): string | null {
  return /^1?[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? digits.slice(-10) : null;
}

/** International prefix dialled from this country, to be replaced by “+” (“00” everywhere, “011” in North America) */
function internationalPrefix(digits: string, country: CountryCode): string | null {
  if (digits.startsWith('00')) return digits.slice(2);
  if ((country === 'CA' || country === 'US') && digits.startsWith('011')) return digits.slice(3);
  return null;
}

/**
 * Phone number comparable from one input to another, read in the establishment's country (France by default): no
 * separators, international prefix replaced by “+”, national number converted to international format. Empty if it
 * isn't a number. A number unknown to the country keeps its digits as is.
 */
export function phoneKeyIn(
  phone: string | null | undefined,
  country: CountryCode = DEFAULT_COUNTRY,
): string {
  let digits = (phone ?? '').replace(SEPARATORS, '');
  const international = internationalPrefix(digits, country);
  if (international !== null) digits = `+${international}`;
  else if (!digits.startsWith('+')) {
    const national = NATIONAL_NUMBER[country](digits);
    if (national !== null) digits = `${COUNTRIES[country].callingCode}${national}`;
  }
  return /^\+?\d{6,15}$/.test(digits) ? digits : '';
}

/**
 * Number in E.164 international format (“+41791234567”), read in the establishment's country if entered in national
 * format. Empty if the input doesn't give a plausible international number (dialling code, then 6 to 14 digits).
 */
export function toE164(
  phone: string | null | undefined,
  country: CountryCode = DEFAULT_COUNTRY,
): string {
  const key = phoneKeyIn(phone, country);
  return /^\+[1-9]\d{5,14}$/.test(key) ? key : '';
}

/* --- North American Numbering Plan (+1): Canada, United States and about twenty other countries and territories ---- */

const codes = (list: string): ReadonlySet<string> => new Set(list.split(' '));

/**
 * Geographic area codes of Canada (landlines and mobiles). Taken on 12/12/2026 from the metadata of libphonenumber-js
 * 1.13.15; a new area code opened by the CRTC gets added here. Non-geographic numbers (600, 622, 633) are not part of
 * it.
 */
export const CANADA_AREA_CODES = codes(
  '204 226 236 249 250 257 263 273 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 450 468 474 506 514 519 ' +
    '548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942',
);

/**
 * Geographic area codes of the United States (50 states and Washington, landlines and mobiles), same source. Not
 * listed: toll-free numbers (800, 833…), premium-rate (900), personal (500, 521…), and the Caribbean territories and
 * countries that share +1 (Puerto Rico, Jamaica, Dominican Republic…), more expensive and exposed to SMS fraud.
 */
export const US_AREA_CODES = codes(
  '201 202 203 205 206 207 208 209 210 212 213 214 215 216 217 218 219 220 223 224 225 227 228 229 231 234 235 239 240 ' +
    '248 251 252 253 254 256 260 262 267 269 270 272 274 276 279 281 283 301 302 303 304 305 307 308 309 310 312 313 ' +
    '314 315 316 317 318 319 320 321 323 324 325 326 327 329 330 331 332 334 336 337 339 341 346 347 350 351 352 353 ' +
    '360 361 363 364 369 380 385 386 401 402 404 405 406 407 408 409 410 412 413 414 415 417 419 423 424 425 430 432 ' +
    '434 435 440 442 443 445 447 448 458 463 464 469 470 472 475 478 479 480 484 501 502 503 504 505 507 508 509 510 ' +
    '512 513 515 516 517 518 520 530 531 534 539 540 541 551 557 559 561 562 563 564 567 570 571 572 573 574 575 580 ' +
    '582 585 586 601 602 603 605 606 607 608 609 610 612 614 615 616 617 618 619 620 623 626 628 629 630 631 636 640 ' +
    '641 645 646 650 651 656 657 659 660 661 662 667 669 678 680 681 682 686 689 701 702 703 704 706 707 708 712 713 ' +
    '714 715 716 717 718 719 720 724 725 726 727 728 730 731 732 734 737 738 740 743 747 748 754 757 760 762 763 765 ' +
    '769 770 771 772 773 774 775 779 781 785 786 801 802 803 804 805 806 808 810 812 813 814 815 816 817 818 820 821 ' +
    '826 828 830 831 832 835 838 839 840 843 845 847 848 850 854 856 857 858 859 860 862 863 864 865 870 872 878 901 ' +
    '903 904 906 907 908 909 910 912 913 914 915 916 917 918 919 920 925 928 929 930 931 934 936 937 938 940 941 943 ' +
    '945 947 948 949 951 952 954 956 959 970 971 972 973 975 978 979 980 983 984 985 986 989',
);

/** Country of a +1 E.164 number: Canada, United States, or null (Caribbean, non-geographic number, malformed) */
export function nanpCountry(e164: string): 'CA' | 'US' | null {
  const match = /^\+1([2-9]\d{2})[2-9]\d{6}$/.exec(e164);
  if (!match?.[1]) return null;
  if (CANADA_AREA_CODES.has(match[1])) return 'CA';
  if (US_AREA_CODES.has(match[1])) return 'US';
  return null;
}
