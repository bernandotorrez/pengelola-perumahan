import type { CSSProperties, HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type IconProps = Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
  /** Pixel size or any CSS length; defaults to 1em so the icon follows the font size. */
  size?: number | string;
  /** Accepted for drop-in compatibility; CSS mask icons have a fixed stroke. */
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
};

export type IconComponent = (props: IconProps) => React.JSX.Element;

/**
 * Builds a CSS icon. The glyph is a CSS mask painted with currentColor (Iconify via the
 * Tailwind plugin), so it needs no SVG runtime and no emoji. Decorative by default; pass
 * `aria-label` to expose it to assistive technology.
 */
export const createIcon = (iconClass: string, displayName: string): IconComponent => {
  const Icon = ({
    className,
    size,
    strokeWidth: _strokeWidth,
    absoluteStrokeWidth: _absoluteStrokeWidth,
    style,
    ...rest
  }: IconProps) => {
    const labelled = Boolean(rest['aria-label'] ?? rest['aria-labelledby']);
    const sizeStyle: CSSProperties | undefined =
      size === undefined ? style : { width: size, height: size, ...style };
    return (
      <span
        role={labelled ? 'img' : undefined}
        aria-hidden={labelled ? undefined : true}
        {...rest}
        className={cn(iconClass, 'sp-icon shrink-0', className)}
        style={sizeStyle}
      />
    );
  };
  Icon.displayName = displayName;
  return Icon;
};
