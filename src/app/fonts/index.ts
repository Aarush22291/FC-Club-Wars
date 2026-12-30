import localFont from "next/font/local";

export const boardFont = localFont({
  src: [
    { path: "./m-plus-rounded-1c-latin-500-normal.woff2", weight: "500" },
    { path: "./m-plus-rounded-1c-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--board-font",
  display: "swap",
});
