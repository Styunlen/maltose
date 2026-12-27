/// <reference types="astro/client" />

declare module "virtual:icons/*" {
  import type { SVGProps } from "react";
  const component: (props: SVGProps<SVGSVGElement>) => React.ReactElement;
  export default component;
}

interface User {
  sub: string;
  email?: string;
  name?: string;
  preferred_username?: string;
}

declare namespace App {
  interface Locals {
    lang: import("@maltose/shared").UiLang;
    user?: User;
    wpToken?: string | null;
    wpUserId?: number | null;
    /** Site chrome fetched in middleware, in parallel with page data. */
    layoutDataPromise?: Promise<import("@/api/ssr").LayoutData>;
  }
}
