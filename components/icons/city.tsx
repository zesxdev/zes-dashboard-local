import * as React from "react";
import { SVGProps } from "react";
const CityIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={20}
    height={20}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M3 21V9l5-3v15" />
    <path d="M8 21V6l5-3v18" />
    <path d="M13 21V9l8-4v16" />
    <path d="M3 21h18" />
    <path d="M6 12h.01" />
    <path d="M10.5 12h.01" />
    <path d="M16 12h.01" />
    <path d="M18.5 12h.01" />
  </svg>
);
export default CityIcon;
