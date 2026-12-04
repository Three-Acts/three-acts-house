import React from 'react';
import {channels} from '@three-acts/core';
import {Field, Modal, ModalClose, ModalDescription, ModalHeading} from './HouseUI.jsx';

export function PostEditor({draft, campaigns, assets, error, onClose, onSave}) {
  return (
    <Modal open={Boolean(draft)} onOpenChange={open => { if (!open) onClose(); }}>
      {draft && (
        <form key={draft.id || 'new'} onSubmit={onSave}>
          <ModalHeading>{draft.id ? 'Edit draft' : 'New draft'}</ModalHeading>
          <ModalDescription>Choose the account, media and time before sending this version for review.</ModalDescription>
          {error && <p className="error" role="status">{error}</p>}
          <Field label="Title"><input name="title" required maxLength={140} defaultValue={draft.title}/></Field>
          <div className="grid grid-cols-1 gap-x-2 min-[420px]:grid-cols-2">
            <Field label="Campaign"><select name="campaign" defaultValue={draft.campaign}>{campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Channel"><select name="channel" defaultValue={draft.channel}>{channels.map(c => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Account"><input name="account" required maxLength={100} defaultValue={draft.account}/></Field>
            <Field label="Publish time (SAST)"><input name="scheduled" type="datetime-local" defaultValue={draft.scheduled}/></Field>
          </div>
          <Field label="Caption"><textarea name="caption" maxLength={10000} rows={5} defaultValue={draft.caption}/></Field>
          <Field label="Media"><select name="assets" multiple size={3} defaultValue={draft.assets}>{assets.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <ModalClose>Close</ModalClose>
            <button className="accent">Save draft</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
