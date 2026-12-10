import React from 'react';

export function Card({ as: Element = 'div', className = '', children, ...props }) {
  const classes = ['m-card', className].filter(Boolean).join(' ');
  return <Element className={classes} {...props}>{children}</Element>;
}

export function PageHeader({ title, subtitle, actions, className = '' }) {
  const heading = (
    <>
      <h1 className="page-title">{title}</h1>
      {subtitle ? <div className="page-sub">{subtitle}</div> : null}
    </>
  );

  if (!actions && !className) return heading;
  return (
    <div className={className || 'page-head'}>
      <div>{heading}</div>
      {actions ? <div>{actions}</div> : null}
    </div>
  );
}

export const ResponsiveTable = React.forwardRef(function ResponsiveTable({ className = 'table', wrapperClassName = '', children, ...props }, ref) {
  const wrapperClass = ['table-responsive', wrapperClassName].filter(Boolean).join(' ');
  return (
    <div className={wrapperClass} ref={ref}>
      <table className={className} {...props}>{children}</table>
    </div>
  );
});

export function FormField({ id, label, className = 'form-group', children }) {
  return (
    <div className={className}>
      {label ? <label htmlFor={id}>{label}</label> : null}
      {children}
    </div>
  );
}
