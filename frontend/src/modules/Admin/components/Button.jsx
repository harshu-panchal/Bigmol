import { forwardRef } from 'react';
import { FiLoader } from 'react-icons/fi';

const Button = forwardRef(({
  children,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  iconPosition = 'left',
  isLoading = false,
  disabled = false,
  className = '',
  onClick,
  type = 'button',
  ...props
}, ref) => {
  // Base styles — Material 3 common button: 40px tall, 500 weight, colour-only hover
  const baseStyles = 'inline-flex items-center justify-center font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none';

  // Size variants (4px grid)
  const sizeStyles = {
    sm: 'h-8 px-3 text-xs gap-1.5',
    md: 'h-10 px-4 text-sm gap-2',
    lg: 'h-12 px-5 text-base gap-2',
  };

  // Variant styles
  const variantStyles = {
    primary: {
      base: 'bg-primary-600 text-white',
      hover: 'hover:bg-primary-700',
      focus: 'focus-visible:ring-primary-600',
      active: '',
    },
    secondary: {
      base: 'bg-white text-gray-800 border border-gray-300',
      hover: 'hover:bg-gray-50',
      focus: 'focus-visible:ring-gray-400',
      active: '',
    },
    danger: {
      base: 'bg-red-600 text-white',
      hover: 'hover:bg-red-700',
      focus: 'focus-visible:ring-red-600',
      active: '',
    },
    success: {
      base: 'bg-success-500 text-white',
      hover: 'hover:bg-success-600',
      focus: 'focus-visible:ring-success-500',
      active: '',
    },
    ghost: {
      base: 'bg-transparent text-gray-700',
      hover: 'hover:bg-gray-100',
      focus: 'focus-visible:ring-gray-400',
      active: '',
    },
    ghostBlue: {
      base: 'bg-transparent text-primary-700',
      hover: 'hover:bg-primary-50',
      focus: 'focus-visible:ring-primary-600',
      active: '',
    },
    ghostRed: {
      base: 'bg-transparent text-red-600',
      hover: 'hover:bg-red-50',
      focus: 'focus-visible:ring-red-500',
      active: '',
    },
    icon: {
      base: 'text-gray-600 bg-transparent',
      hover: 'hover:bg-gray-100 hover:text-gray-900',
      focus: 'focus-visible:ring-gray-400',
      active: '',
    },
    iconBlue: {
      base: 'text-primary-700 bg-transparent',
      hover: 'hover:bg-primary-50',
      focus: 'focus-visible:ring-primary-600',
      active: '',
    },
    iconRed: {
      base: 'text-red-600 bg-transparent',
      hover: 'hover:bg-red-50',
      focus: 'focus-visible:ring-red-500',
      active: '',
    },
  };

  const styles = variantStyles[variant] || variantStyles.primary;
  const sizeStyle = sizeStyles[size] || sizeStyles.md;

  // Icon-only buttons don't need gap
  const isIconOnly = (variant.startsWith('icon') || (Icon && !children));
  const gapStyle = isIconOnly ? '' : sizeStyle.split(' ').find(s => s.startsWith('gap'));

  const buttonClasses = `
    ${baseStyles}
    ${styles.base}
    ${!disabled && !isLoading ? styles.hover : ''}
    ${styles.focus}
    ${styles.active}
    ${isIconOnly ? 'h-10 w-10 text-lg' : sizeStyle.replace(gapStyle || '', '').trim()}
    ${gapStyle && !isIconOnly ? gapStyle : ''}
    rounded-lg
    ${className}
  `.replace(/\s+/g, ' ').trim();

  const content = (
    <>
      {isLoading && (
        <FiLoader className="animate-spin" />
      )}
      {!isLoading && Icon && iconPosition === 'left' && (
        <Icon className="flex-shrink-0" />
      )}
      {children && <span>{children}</span>}
      {!isLoading && Icon && iconPosition === 'right' && (
        <Icon className="flex-shrink-0" />
      )}
    </>
  );

  return (
    <button
      ref={ref}
      type={type}
      onClick={onClick}
      disabled={disabled || isLoading}
      className={buttonClasses}
      {...props}
    >
      {content}
    </button>
  );
});

Button.displayName = 'Button';

export default Button;

