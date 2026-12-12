import React, { useEffect, useState } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer',
  {
    variants: {
      variant: {
        primary: 'btn-accent shadow-xs',
        navy: 'bg-[#0B162C] text-white hover:bg-[#132347] dark:bg-white dark:text-[#0B162C] dark:hover:bg-slate-200',
        secondary:
          'bg-slate-100 text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
        outline:
          'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800',
        ghost:
          'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
        destructive: 'bg-red-600 text-white hover:bg-red-700',
      },
      size: {
        sm: 'h-9 px-3 text-xs',
        md: 'h-10 px-4 text-sm',
        lg: 'h-11 px-6 text-sm',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  )
);
Button.displayName = 'Button';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 focus-visible:border-blue-600 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0D1526] dark:text-slate-100 dark:placeholder:text-slate-500',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[96px] w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 focus-visible:border-blue-600 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0D1526] dark:text-slate-100 dark:placeholder:text-slate-500',
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 focus-visible:border-blue-600 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0D1526] dark:text-slate-100',
        className
      )}
      {...props}
    />
  )
);
Select.displayName = 'Select';

export function FieldLabel({
  children,
  htmlFor,
  optional,
}: {
  children: React.ReactNode;
  htmlFor?: string;
  optional?: boolean;
}) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
      <span>{children}</span>
      {optional && <span className="font-normal text-slate-400">Facultatif</span>}
    </label>
  );
}

export function SoraLogo({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg className="h-7 w-7 shrink-0" viewBox="0 0 512 512" fill="none" aria-hidden="true">
        <rect width="512" height="512" rx="116" fill="#0B162C" />
        <path d="M256 108L204 146V218L256 254V108Z" fill="#FFFFFF" />
        <path d="M256 108L308 146V218L256 254V108Z" fill="#2563EB" />
        <path d="M132 198L244 270V394L132 322V198Z" fill="#FFFFFF" />
        <path d="M380 198L268 270V394L380 322V198Z" fill="#2563EB" />
        <path d="M256 266L288 246V356L256 378V266Z" fill="#7C3AED" />
      </svg>
      {!compact && (
        <span
          className={cn(
            'font-display text-lg font-bold tracking-tight',
            light ? 'text-white' : 'text-[#0B162C] dark:text-white'
          )}
        >
          SORA
        </span>
      )}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'w-full rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#0D1526] max-h-[90vh] flex flex-col',
          maxWidth
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
            {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Supprimer',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
          Annuler
        </Button>
        <Button type="button" variant="destructive" onClick={onConfirm} disabled={loading}>
          {loading ? 'En cours...' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900/40">
      <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">{title}</h4>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-14 animate-pulse rounded-xl border border-slate-100 bg-slate-100/80 dark:border-slate-800 dark:bg-slate-800/40"
        />
      ))}
    </div>
  );
}

export function PWAInstallButton({
  variant = 'outline',
  size = 'sm',
  className,
}: {
  variant?: 'primary' | 'outline' | 'navy' | 'ghost';
  size?: 'sm' | 'md';
  className?: string;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Never render a fake install button when not installable or already installed
  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button type="button" variant={variant} size={size} onClick={install} className={className}>
        <Download className="h-4 w-4" />
        Installer SORA
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button type="button" variant={variant} size={size} onClick={() => setShowIOSGuide(true)} className={className}>
          <Share className="h-4 w-4" />
          Installer SORA
        </Button>
        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Installer SORA sur iPhone / iPad"
          maxWidth="max-w-sm"
        >
          <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            <li>1. Touchez le bouton <strong>Partager</strong> dans la barre de Safari.</li>
            <li>2. Faites défiler et sélectionnez <strong>Sur l’écran d’accueil</strong>.</li>
            <li>3. Validez pour lancer SORA en plein écran comme une application native.</li>
          </ol>
          <div className="mt-5 flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setShowIOSGuide(false)}>
              Compris
            </Button>
          </div>
        </Modal>
      </>
    );
  }

  return null;
}

export function OfflineBanner({ pendingCount = 0 }: { pendingCount?: number }) {
  const isOnline = useOnlineStatus();
  if (isOnline && pendingCount === 0) return null;

  return (
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-md dark:border-amber-700/60 dark:bg-amber-950/90 dark:text-amber-100 md:bottom-4">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>
        {!isOnline
          ? 'Mode hors connexion — consultation en cache active'
          : `Synchronisation en cours (${pendingCount} modification${pendingCount > 1 ? 's' : ''})`}
      </span>
    </div>
  );
}
