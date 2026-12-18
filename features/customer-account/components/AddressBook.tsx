"use client";
import { useActionState, useState } from "react";
import { CheckboxField, Field, FormAlert, SelectField, SubmitButton, type FormAction } from "@/components/ui/form-parts";
import { SRI_LANKA_DISTRICTS } from "@/shared/districts";

export interface AddressView {
  readonly id: string;
  readonly label: string;
  readonly recipientName: string;
  readonly line1: string;
  readonly line2: string | null;
  readonly city: string;
  readonly district: string;
  readonly postalCode: string | null;
  readonly isDefault: boolean;
}

export interface AddressActions {
  readonly add: FormAction;
  readonly update: FormAction;
  readonly remove: FormAction;
  readonly setDefault: FormAction;
}

function AddressFields({ state, address }: { state: Parameters<typeof Field>[0]["state"]; address?: AddressView }) {
  const value = (v: string | null | undefined) => (v ? { defaultValue: v } : {});
  return (
    <>
      <Field name="label" label="Name for this address" hint="For example Home or Office." {...value(address?.label ?? "Home")} state={state} />
      <Field name="recipientName" label="Recipient's name" autoComplete="name" {...value(address?.recipientName)} state={state} />
      <Field name="line1" label="Street address" autoComplete="address-line1" {...value(address?.line1)} state={state} />
      <Field name="line2" label="Apartment, floor (optional)" autoComplete="address-line2" required={false} {...value(address?.line2)} state={state} />
      <Field name="city" label="City or town" autoComplete="address-level2" {...value(address?.city)} state={state} />
      <SelectField name="district" label="District" options={SRI_LANKA_DISTRICTS} defaultValue={address?.district ?? "Colombo"} state={state} />
      <Field name="postalCode" label="Postal code (optional)" autoComplete="postal-code" inputMode="numeric" maxLength={5} required={false} {...value(address?.postalCode)} state={state} />
      {!address?.isDefault && <CheckboxField name="makeDefault" state={state}>Use as my default delivery address</CheckboxField>}
    </>
  );
}

function AddressForm({ action, address, onDone }: { action: FormAction; address?: AddressView; onDone: () => void }) {
  const [state, formAction, pending] = useActionState(async (prev: Parameters<FormAction>[0], data: FormData) => {
    const result = await action(prev, data);
    if (result?.ok) onDone();
    return result;
  }, null);
  return (
    <form action={formAction} className="space-y-4 border border-neutral-200 p-4" noValidate>
      <FormAlert state={state} />
      {address && <input type="hidden" name="addressId" value={address.id} />}
      <AddressFields state={state} {...(address ? { address } : {})} />
      <div className="flex flex-wrap gap-3">
        <SubmitButton pending={pending} className="btn-primary">{address ? "Save address" : "Add address"}</SubmitButton>
        <button type="button" onClick={onDone} className="btn-outline">Cancel</button>
      </div>
    </form>
  );
}

function SmallAction({ action, addressId, label }: { action: FormAction; addressId: string; label: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction}>
      <input type="hidden" name="addressId" value={addressId} />
      <button type="submit" disabled={pending} className="min-h-10 text-xs uppercase tracking-[0.2em] underline underline-offset-4">{label}</button>
      {state && !state.ok && <FormAlert state={state} />}
    </form>
  );
}

function AddressCard({ address, actions, onEdit }: { address: AddressView; actions: AddressActions; onEdit: () => void }) {
  return (
    <li className="border border-neutral-200 p-4">
      <p className="text-xs uppercase tracking-[0.2em]">{address.label}{address.isDefault && <span className="ml-2 text-blush-deep">Default</span>}</p>
      <address className="mt-2 text-sm not-italic leading-relaxed">
        {address.recipientName}<br />{address.line1}{address.line2 && <>, {address.line2}</>}<br />
        {address.city}, {address.district}{address.postalCode && ` ${address.postalCode}`}
      </address>
      <div className="mt-3 flex flex-wrap gap-4">
        <button type="button" onClick={onEdit} className="min-h-10 text-xs uppercase tracking-[0.2em] underline underline-offset-4">Edit</button>
        {!address.isDefault && <SmallAction action={actions.setDefault} addressId={address.id} label="Make default" />}
        <SmallAction action={actions.remove} addressId={address.id} label="Delete" />
      </div>
    </li>
  );
}

/** Saved delivery addresses (at most `max`): add, edit, delete and choose the default. */
export function AddressBook({ addresses, actions, max }: { addresses: readonly AddressView[]; actions: AddressActions; max: number }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <div className="space-y-6">
      <ul className="grid gap-4 sm:grid-cols-2">
        {addresses.map((address) => editing === address.id
          ? <li key={address.id} className="sm:col-span-2"><AddressForm action={actions.update} address={address} onDone={() => setEditing(null)} /></li>
          : <AddressCard key={address.id} address={address} actions={actions} onEdit={() => setEditing(address.id)} />)}
      </ul>
      {editing === "new" && <AddressForm action={actions.add} onDone={() => setEditing(null)} />}
      {editing !== "new" && (addresses.length < max
        ? <button type="button" onClick={() => setEditing("new")} className="btn-outline">Add an address</button>
        : <p className="text-sm text-neutral-700">You can save up to {max} addresses. Delete one to add another.</p>)}
    </div>
  );
}
