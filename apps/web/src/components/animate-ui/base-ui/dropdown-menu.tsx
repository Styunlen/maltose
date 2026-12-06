"use client";

import * as React from "react";
import { Menu } from "@base-ui/react";
import { cn } from "@/lib/utils";

/**
 * Base UI Menu wrapper (ADR-0050). Mirrors the shadcn/Radix-style API used
 * elsewhere in the codebase so call sites can swap `animate-ui/radix/*` /
 * `radix-ui` for `animate-ui/base-ui/*` without changing their JSX shape.
 *
 * Base UI's `Menu` gives us portal-to-body, Escape/arrow-key navigation,
 * typeahead, `aria-haspopup="menu"` and focus return for free; this wrapper
 * only adds the open-state context (so the trigger can expose `aria-expanded`)
 * and the shared Tailwind styling.
 *
 * TODO(base-ui-migration): this is the first Base UI surface. The remaining
 * `animate-ui/radix/*` and `radix-ui` components should migrate over time.
 */

type Side = "top" | "bottom" | "left" | "right";
type Align = "start" | "center" | "end";

type DropdownMenuProps = React.ComponentProps<typeof Menu.Root>;
type DropdownMenuTriggerProps = React.ComponentProps<typeof Menu.Trigger>;
type DropdownMenuContentProps = React.ComponentProps<typeof Menu.Popup> & {
  side?: Side;
  align?: Align;
  sideOffset?: number;
  alignOffset?: number;
  container?: React.ComponentProps<typeof Menu.Portal>["container"];
};
type DropdownMenuItemProps = React.ComponentProps<typeof Menu.Item> & {
  inset?: boolean;
};
type DropdownMenuLabelProps = React.ComponentProps<typeof Menu.GroupLabel> & {
  inset?: boolean;
};
type DropdownMenuSeparatorProps = React.ComponentProps<typeof Menu.Separator>;
type DropdownMenuGroupProps = React.ComponentProps<typeof Menu.Group>;
type DropdownMenuShortcutProps = React.ComponentProps<"span">;

const DropdownMenuContext = React.createContext<{ open: boolean }>({
  open: false,
});

const useDropdownMenu = () => React.useContext(DropdownMenuContext);

function DropdownMenu({
  children,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  modal = false,
  ...props
}: DropdownMenuProps) {
  const [open, setOpen] = React.useState(openProp ?? defaultOpen);

  React.useEffect(() => {
    if (openProp !== undefined) setOpen(openProp);
  }, [openProp]);

  const handleOpenChange = React.useCallback<
    NonNullable<DropdownMenuProps["onOpenChange"]>
  >(
    (next, eventDetails) => {
      setOpen(next);
      onOpenChange?.(next, eventDetails);
    },
    [onOpenChange],
  );

  return (
    <DropdownMenuContext.Provider value={{ open }}>
      <Menu.Root
        data-slot="dropdown-menu"
        open={openProp ?? open}
        defaultOpen={defaultOpen}
        onOpenChange={handleOpenChange}
        modal={modal}
        {...props}
      >
        {children}
      </Menu.Root>
    </DropdownMenuContext.Provider>
  );
}

function DropdownMenuTrigger({
  className,
  render,
  children,
  ...props
}: DropdownMenuTriggerProps) {
  const { open } = useDropdownMenu();
  return (
    <Menu.Trigger
      data-slot="dropdown-menu-trigger"
      aria-expanded={open}
      className={className}
      render={render}
      {...props}
    >
      {children}
    </Menu.Trigger>
  );
}

function DropdownMenuContent({
  className,
  side = "bottom",
  align = "center",
  sideOffset = 4,
  alignOffset = 0,
  ...props
}: DropdownMenuContentProps) {
  return (
    <Menu.Portal>
      <Menu.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        className="outline-none"
      >
        <Menu.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-none",
            "data-[open]:animate-in data-[open]:fade-in-0 data-[open]:zoom-in-95",
            "data-[closed]:animate-out data-[closed]:fade-out-0 data-[closed]:zoom-out-95",
            className,
          )}
          {...props}
        />
      </Menu.Positioner>
    </Menu.Portal>
  );
}

function DropdownMenuItem({
  className,
  inset,
  ...props
}: DropdownMenuItemProps) {
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      className={cn(
        "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none",
        "data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
        inset && "pl-8",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: DropdownMenuLabelProps) {
  return (
    <Menu.GroupLabel
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn("px-2 py-1.5 text-sm font-semibold", inset && "pl-8", className)}
      {...props}
    />
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: DropdownMenuSeparatorProps) {
  return (
    <Menu.Separator
      data-slot="dropdown-menu-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

function DropdownMenuGroup(props: DropdownMenuGroupProps) {
  return <Menu.Group data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuShortcut({
  className,
  ...props
}: DropdownMenuShortcutProps) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn("ml-auto text-xs tracking-widest text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup,
  DropdownMenuShortcut,
  type DropdownMenuProps,
  type DropdownMenuTriggerProps,
  type DropdownMenuContentProps,
  type DropdownMenuItemProps,
  type DropdownMenuLabelProps,
  type DropdownMenuSeparatorProps,
  type DropdownMenuGroupProps,
  type DropdownMenuShortcutProps,
};
