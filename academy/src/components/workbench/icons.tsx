/** Workbench icons that the shared set (components/ui/Icon) lacks; same grid, 1.6 stroke and round joins so they read as one set. */
import type { ReactNode, SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function make(paths: ReactNode, displayName: string) {
  const Icon = ({ size = 16, ...rest }: IconProps) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {paths}
    </svg>
  );
  Icon.displayName = displayName;
  return Icon;
}

export const IconPlay = make(<path d="M7 4.5v15a.6.6 0 0 0 .9.5l11.6-7.5a.6.6 0 0 0 0-1L7.9 4a.6.6 0 0 0-.9.5Z" />, 'IconPlay');
export const IconCheck = make(<path d="m5 12.5 4.5 4.5L19 7.5" />, 'IconCheck');
export const IconReset = make(<><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" /><path d="M3.5 4v4.5H8" /></>, 'IconReset');
export const IconBulb = make(<><path d="M9 18h6" /><path d="M10 21.5h4" /><path d="M12 2.5a6.5 6.5 0 0 0-4 11.6c.7.6 1 1.3 1 2.2V17h6v-.7c0-.9.4-1.6 1-2.2a6.5 6.5 0 0 0-4-11.6Z" /></>, 'IconBulb');
export const IconEye = make(<><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>, 'IconEye');
export const IconStop = make(<rect x="6" y="6" width="12" height="12" rx="1.5" />, 'IconStop');
export const IconDownload = make(<><path d="M12 3.5v12" /><path d="m7 11 5 5 5-5" /><path d="M4 20.5h16" /></>, 'IconDownload');
export const IconDatabase = make(<><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>, 'IconDatabase');
export const IconTable = make(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9.5h18" /><path d="M9.5 9.5V20" /></>, 'IconTable');
export const IconFile = make(<><path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8Z" /><path d="M14 2.5V8h5.5" /></>, 'IconFile');
export const IconFolder = make(<path d="M3 6.5a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />, 'IconFolder');
export const IconTerminal = make(<><path d="m5 7 5 5-5 5" /><path d="M12.5 18H19" /></>, 'IconTerminal');
export const IconX = make(<><path d="M6 6l12 12" /><path d="M18 6 6 18" /></>, 'IconX');
export const IconPlus = make(<><path d="M12 5v14" /><path d="M5 12h14" /></>, 'IconPlus');
export const IconChevronDown = make(<path d="m6 9 6 6 6-6" />, 'IconChevronDown');
export const IconChevronRight = make(<path d="m9 6 6 6-6 6" />, 'IconChevronRight');
export const IconArrowLeft = make(<><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></>, 'IconArrowLeft');
export const IconArrowRight = make(<><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>, 'IconArrowRight');
export const IconCircleCheck = make(<><circle cx="12" cy="12" r="9.5" /><path d="m8 12.5 2.8 2.8L16.5 9.5" /></>, 'IconCircleCheck');
export const IconCircleX = make(<><circle cx="12" cy="12" r="9.5" /><path d="m9 9 6 6" /><path d="m15 9-6 6" /></>, 'IconCircleX');
export const IconAlert = make(<><path d="M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9.5v4" /><path d="M12 17h.01" /></>, 'IconAlert');
export const IconKey = make(<><circle cx="7.5" cy="15.5" r="4" /><path d="m10.5 12.5 9-9" /><path d="m16 7 3 3" /><path d="m18.5 4.5 2 2" /></>, 'IconKey');
export const IconCopy = make(<><rect x="8.5" y="8.5" width="12" height="12" rx="2" /><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" /></>, 'IconCopy');
export const IconHistory = make(<><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" /><path d="M3.5 4v4.5H8" /><path d="M12 7.5V12l3 2" /></>, 'IconHistory');
export const IconSearch = make(<><circle cx="11" cy="11" r="7" /><path d="m20.5 20.5-4.5-4.5" /></>, 'IconSearch');
export const IconBrowser = make(<><rect x="2.5" y="4" width="19" height="16" rx="2" /><path d="M2.5 9h19" /><path d="M6 6.5h.01" /><path d="M9 6.5h.01" /></>, 'IconBrowser');
export const IconLaptop = make(<><rect x="4" y="5" width="16" height="11" rx="1.5" /><path d="M2 19.5h20" /></>, 'IconLaptop');
export const IconBox = make(<><path d="M21 8 12 3 3 8v8l9 5 9-5Z" /><path d="m3 8 9 5 9-5" /><path d="M12 13v8" /></>, 'IconBox');
export const IconCloud = make(<path d="M7 19a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.5A3.8 3.8 0 0 1 17.5 19Z" />, 'IconCloud');
export const IconOffline = make(<><path d="m3 3 18 18" /><path d="M8.5 16.5a5 5 0 0 1 7 0" /><path d="M5 12.9a10 10 0 0 1 5.2-2.7" /><path d="M19 12.9a10 10 0 0 0-2.4-1.7" /><path d="M2 9a15 15 0 0 1 4.2-2.6" /><path d="M22 9a15 15 0 0 0-11-3.9" /></>, 'IconOffline');
export const IconPipeline = make(<><circle cx="5" cy="6" r="2.5" /><circle cx="19" cy="18" r="2.5" /><path d="M7.5 6H14a3 3 0 0 1 3 3v6.5" /><path d="M5 8.5V15a3 3 0 0 0 3 3h8.5" /></>, 'IconPipeline');
export const IconPython = make(<><path d="M12 3c-4 0-4 1.7-4 3v2h4.5v1H6c-2 0-3 1.5-3 4s1 4 3 4h2v-2.5c0-1.4 1.1-2.5 2.5-2.5h4c1.4 0 2.5-1.1 2.5-2.5V6c0-1.6-1.4-3-5-3Z" /><path d="M12 21c4 0 4-1.7 4-3v-2h-4.5v-1H18c2 0 3-1.5 3-4" /><path d="M10 5.5h.01" /><path d="M14 18.5h.01" /></>, 'IconPython');
export const IconSave = make(<><path d="M5 3.5h11l3.5 3.5v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5Z" /><path d="M7.5 3.5v5h8v-5" /><path d="M7.5 20.5v-6h9v6" /></>, 'IconSave');
export const IconUpload = make(<><path d="M12 15.5v-12" /><path d="m7 8 5-5 5 5" /><path d="M4 20.5h16" /></>, 'IconUpload');
