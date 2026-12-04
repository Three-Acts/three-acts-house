import React from 'react';
import { Dialog } from '@base-ui/react/dialog';

export function Brand() {
  return (
    <div className="brand">
      <span className="brandMark" aria-hidden="true">Ⅲ</span>
      <span>House<small>THREE ACTS STUDIO</small></span>
    </div>
  );
}

export function PanelHeader({children}) {
  return <div className="panelTitle">{children}</div>;
}

export function EmptyState({children}) {
  return <div className="empty"><span aria-hidden="true">◇</span>{children}</div>;
}

export function Modal({open, onOpenChange, children}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="houseBackdrop" />
        <Dialog.Popup className="houseModal">{children}</Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ModalHeading({children}) {
  return <Dialog.Title className="mb-1 text-[21px]">{children}</Dialog.Title>;
}

export function ModalDescription({children}) {
  return <Dialog.Description className="mb-3 text-sm text-house-muted">{children}</Dialog.Description>;
}

export function ModalClose({children}) {
  return <Dialog.Close type="button">{children}</Dialog.Close>;
}

export function Field({label, children}) {
  return <label>{label}{children}</label>;
}
