import { CANCELLED_PHOTO_DAYS, CART_DAYS, ORDER_PHOTO_DAYS } from "@/shared/retention";
// Information pages (how it works, sizes, shipping, legal drafts, contact). Static copy in the code;
// the sitemap lists the approved ones (prompt 14).

/** `draft` pages are placeholders awaiting the owner's and their lawyer's approval: not indexed. */
export type InfoPage = { title: string; description: string; steps?: string[]; body: string[]; draft?: boolean };

export const INFO_PAGES: Readonly<Record<string, InfoPage>> = {
  "how-it-works": {
    title: "How It Works",
    description: "How Secret Life personalised photo frames are made: upload your photos, approve a free digital proof, then we print, frame and deliver island-wide.",
    steps: [
      "Choose a frame, size and colour, and upload your photos.",
      "Our designer edits your photos and sends a digital proof within 24 hours.",
      "Approve the proof or ask for changes. Two revisions are free.",
      "We print on premium paper, frame by hand and deliver island-wide.",
    ],
    body: ["Nothing is printed until you approve your proof, so you always know exactly what you will receive."],
  },
  "size-guide": {
    title: "Frame Size Guide",
    description: "Frame sizes from Small (6 × 8 in) to Statement (20 × 30 in), and where each one works best in your home.",
    body: [
      "Small (6 × 8 in) suits desks and bedside tables. A4 (8.3 × 11.7 in) and Medium (12 × 16 in) suit shelves and small walls.",
      "A3 (11.7 × 16.5 in) and Large (16 × 20 in) work as feature-wall pieces, and Statement (20 × 30 in) fills a living-room wall.",
      "Open the size guide on any product page to see every size drawn to scale next to a person.",
    ],
  },
  "photo-tips": {
    title: "Photo Tips",
    description: "How to choose photos that print beautifully: use originals, good light and sharp faces, especially for large frames.",
    body: [
      "Upload the original photo from your phone or camera, not a screenshot or a copy forwarded on WhatsApp, which loses detail.",
      "Choose well-lit photos with faces in focus. For Large and Statement sizes, photos of at least 3000 px on the long side work best.",
      "Not sure about a photo? Upload it anyway. Our designer will tell you if it is too low-resolution for the size you chose.",
    ],
  },
  shipping: {
    title: "Shipping & Delivery",
    description: "Island-wide delivery in Sri Lanka within 2–4 working days of printing. Rs 400 delivery fee, free on orders over Rs 12,000.",
    body: [
      "Personalised frames are printed within 2–3 days of proof approval, then delivered island-wide within 2–4 working days.",
      "A flat Rs 400 delivery fee applies, with free delivery on orders over Rs 12,000. Pay by card (PayHere) or bank transfer.",
      "Need it by a specific date? Tell us the occasion and date at checkout and we will plan around it.",
    ],
  },
  // TODO(client): draft wording. The owner and their lawyer must approve both texts before launch
  // (PDPA No. 9 of 2022, Electronic Transactions Act). Publishing a new text means a new version
  // in shared/legal/terms-versions.ts.
  privacy: {
    title: "Privacy Policy (draft)",
    description: "How Secret Life collects, uses, keeps and protects your personal data, and how to download or delete it.",
    draft: true,
    body: [
      "Secret Life is the controller of the personal data you give us. We collect only what we need to make and deliver your order: your name, email address and password (stored only as a secure hash), your delivery addresses, a phone number for each order, the details and photos you send for personalisation, and the payment method you choose. Card details are entered only on PayHere's page; we never see or store them.",
      "Your account: when you sign up we send a 6-digit code to your email to confirm it is yours. Codes are stored only in a scrambled form and expire after 10 minutes. We record which version of our Terms and this policy you accepted and when.",
      "We use your data to perform our contract with you: to design, print and deliver your order, and to send you order and account emails. Marketing emails are sent only if you opt in, and you can stop them at any time from your account's Privacy page.",
      "Your photos are used only to design and print your order. We never use them in a gallery, on social media or in advertising without your separate written consent, and we never run face recognition on them.",
      `Photos you upload but don't order: when you take a photo out of your cart, empty your cart or sign out, we delete it from our servers, normally within 2 days. If you leave your cart untouched for ${CART_DAYS} days, it expires and its photos are deleted in the same way.`,
      `Photos you order: we delete your photos and design proofs within ${ORDER_PHOTO_DAYS} days after your order ships, or ${CANCELLED_PHOTO_DAYS} days after it is cancelled. After that we can't reprint from them, so please keep your originals and tell us about any problem with your order as soon as it arrives.`,
      "Other data we keep: bank-transfer slips for 1 year as proof of payment; order records for 7 years for accounting, with names and addresses removed after 2 years; server logs for 30 days.",
      `What we keep in your browser: your cart, with small previews of your photos, for ${CART_DAYS} days after you last change it; it is removed when you order or sign out, or on your next visit after it expires. We also note which announcements in our pop-up you have seen, so they aren't shown again. The details you type at checkout (such as your address and phone number) stay only until you close the tab, order or sign out. We also use cookies that keep you signed in and, for up to 30 days, link uploaded photos to your cart. On a shared computer, please sign out when you finish.`,
      "Product reviews: if you rate a product, your stars and any words you add are shown on its page with your first name and the first letter of your last name, and a \"Verified buyer\" mark if you ordered it. Your email is never shown. You can change your review at any time, and we may hide reviews that break our rules.",
      "Your rights: from your account's Privacy page you can download your data as a file and delete your account. Deleting it removes your name, email, addresses, sessions and product reviews and schedules your photos for deletion; order records we must keep for accounting stay, with your personal details removed. You can also correct your details at any time.",
      "Where your data is processed: our database (Neon) is in Singapore, our website and photo storage run on Cloudflare's global network, emails are sent through our email provider, and payments are handled by PayHere in Sri Lanka. A full list of processors is available on request.",
      "Questions or requests about your data: message us on WhatsApp or Facebook.",
    ],
  },
  terms: {
    title: "Terms of Sale (draft)",
    description: "The terms that apply when you order personalised frames and wall art from Secret Life.",
    draft: true,
    body: [
      "Prices are in Sri Lankan rupees and include everything shown before you pay, including delivery. Personalised items are made for you, so they can't be returned for a change of mind, but if an item arrives damaged or defective we will repair, replace or refund it.",
      "Nothing personalised is printed until you approve your digital proof. Two rounds of changes are free.",
      "The full Terms of Sale are being finalised and will replace this summary before launch.",
    ],
  },
  contact: {
    title: "Contact Us",
    description: "Questions about a frame, a proof or your order? Message Secret Life on WhatsApp or Facebook.",
    body: ["Message us on WhatsApp or Facebook. We usually reply within a few hours."],
  },
};

/** Slugs of the pages that may be indexed (approved copy, not drafts). */
export function indexableInfoPages(): string[] {
  return Object.entries(INFO_PAGES).filter(([, page]) => page.draft !== true).map(([slug]) => slug);
}
