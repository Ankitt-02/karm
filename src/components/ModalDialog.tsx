import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  wide?: boolean;
  tone?: 'navy' | 'burgundy';
  children: ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  wide = false,
  tone = 'navy',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };

    const handleCancel = (e: Event) => {
      e.preventDefault();
      if (dialog.open) {
        dialog.close();
      } else {
        onCloseRef.current();
      }
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = isOutside(e);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(e)) {
        dialog.close();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [open]);

  if (!open) return null;

  const isBurgundy = tone === 'burgundy';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={wide ? 'dialog-wide' : undefined}
      style={
        isBurgundy
          ? { backgroundColor: '#26131A', borderColor: '#6E3847' }
          : undefined
      }
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div
        className={`flex max-h-[88dvh] flex-col text-[#F5F1E8] ${
          isBurgundy ? 'bg-[#26131A]' : 'bg-[#171E2B]'
        }`}
      >
        <div
          className={`flex items-start justify-between gap-4 border-b px-6 py-5 ${
            isBurgundy ? 'border-[#6E3847]/70' : 'border-[#354256]'
          }`}
        >
          <div className="min-w-0">
            <h1
              id={titleId}
              className="font-editorial text-2xl font-medium tracking-tight text-[#F5F1E8]"
            >
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1 text-sm text-[#B3BDCC]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close dialog"
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border text-[#B3BDCC] transition-colors hover:text-[#F5F1E8] ${
              isBurgundy
                ? 'border-[#6E3847] bg-[#341A23] hover:bg-[#46222E]'
                : 'border-[#354256] bg-[#202B3D] hover:bg-[#29374B]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </dialog>
  );
}
