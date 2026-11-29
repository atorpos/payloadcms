/**
 * Choices of the personal website's content. The website maps each value to an icon
 * (components/SiteIcons.jsx in the website repo), so keep the values once they're in use; labels
 * can change freely. To add one, add it here and to the website's map, otherwise the website shows
 * it without an icon.
 */

/** Icons of the main menu (react-icons on the website) */
export const menuIcons = [
  { label: "Home", value: "home" },
  { label: "Person", value: "user" },
  { label: "Briefcase", value: "briefcase" },
  { label: "Pencil", value: "pencil" },
  { label: "Trophy", value: "trophy" },
  { label: "Envelope", value: "envelope" },
  { label: "Camera", value: "camera" },
  { label: "Picture", value: "picture" },
  { label: "Book", value: "book" },
  { label: "Note", value: "note" },
  { label: "Star", value: "star" },
  { label: "Heart", value: "heart" },
  { label: "Globe", value: "globe" },
  { label: "Rocket", value: "rocket" },
  { label: "Light bulb", value: "bulb" },
  { label: "Chart", value: "graph" },
  { label: "People", value: "people" },
  { label: "Calendar", value: "calendar" },
  { label: "Screen", value: "screen" },
  { label: "Smartphone", value: "smartphone" },
  { label: "Diamond", value: "diamond" },
];

/** Social networks of the links under the menu */
export const socialPlatforms = [
  { label: "GitHub", value: "github" },
  { label: "LinkedIn", value: "linkedin" },
  { label: "YouTube", value: "youtube" },
  { label: "X", value: "x" },
  { label: "Instagram", value: "instagram" },
  { label: "Facebook", value: "facebook" },
  { label: "Medium", value: "medium" },
  { label: "Stack Overflow", value: "stackoverflow" },
  { label: "Dribbble", value: "dribbble" },
  { label: "Behance", value: "behance" },
  { label: "TikTok", value: "tiktok" },
  { label: "Email", value: "email" },
  { label: "Website", value: "website" },
];

/** Kinds of contact details on the Contact page; each has its own icon */
export const contactDetailTypes = [
  { label: "Phone", value: "phone" },
  { label: "Email", value: "email" },
  { label: "Location", value: "location" },
  ...socialPlatforms.filter(({ value }) => value !== "email"),
  { label: "Other", value: "other" },
];

/** What an app's site tells search engines it is (schema.org applicationCategory) */
export const appCategories = [
  { label: "Sports", value: "SportsApplication" },
  { label: "Utilities", value: "UtilitiesApplication" },
  { label: "Lifestyle", value: "LifestyleApplication" },
  { label: "Entertainment", value: "EntertainmentApplication" },
  { label: "Health & fitness", value: "HealthApplication" },
  { label: "Productivity", value: "BusinessApplication" },
  { label: "Finance", value: "FinanceApplication" },
  { label: "Education", value: "EducationalApplication" },
  { label: "Game", value: "GameApplication" },
  { label: "Travel", value: "TravelApplication" },
];

/** Icons of an app's features (react-icons on the website, layouts/Product.jsx there) */
export const appSymbols = [
  { label: "Check mark", value: "check" },
  { label: "Chart", value: "chart" },
  { label: "Dollar", value: "dollar" },
  { label: "Trade (arrows)", value: "trade" },
  { label: "Bell", value: "bell" },
  { label: "Trophy", value: "trophy" },
  { label: "Star", value: "star" },
  { label: "People", value: "people" },
  { label: "Calendar", value: "calendar" },
  { label: "Search", value: "search" },
  { label: "Smartphone", value: "smartphone" },
  { label: "Watch", value: "watch" },
  { label: "Lock", value: "lock" },
  { label: "Shield", value: "shield" },
  { label: "Map pin", value: "map" },
  { label: "Cloud", value: "cloud" },
  { label: "Globe", value: "globe" },
  { label: "Lightning", value: "zap" },
  { label: "Share", value: "share" },
  { label: "Ticket", value: "ticket" },
];

/** How the website presents a page of an app's site */
export const appPageKinds = [
  { label: "Terms of Use", value: "terms" },
  { label: "Privacy policy", value: "privacy" },
  { label: "Story or announcement", value: "story" },
  { label: "Support", value: "support" },
  { label: "Other page", value: "page" },
];
