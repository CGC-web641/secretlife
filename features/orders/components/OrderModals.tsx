"use client";
import { useId, useState } from "react";
import { PackageCheck, Truck } from "lucide-react";
import { Modal } from "@/components/ui/admin";
import type { StaffOrderDto } from "@/shared/schemas/orders";
import type { OrderActionRunner } from "./useOrderAction";

function ErrorText({ id, text }: { id: string; text: string | null | undefined }) {
  return <p id={id} role="alert" aria-live="assertive" className="mt-2 text-sm text-blush-deep">{text}</p>;
}

export interface NoteModalProps {
  readonly title: string;
  readonly label: string;
  readonly placeholder: string;
  readonly submitLabel: string;
  readonly minLength: number;
  readonly maxLength: number;
  readonly intro?: React.ReactNode;
  readonly runner: OrderActionRunner;
  readonly onClose: () => void;
  readonly onSubmit: (text: string) => void;
}

/** A modal with one required text field: changes requested, approval evidence, cancel reason. */
export function NoteModal({ title, label, placeholder, submitLabel, minLength, maxLength, intro, runner, onClose, onSubmit }: NoteModalProps) {
  const id = useId();
  const [text, setText] = useState("");
  const tooShort = text.trim().length < minLength;
  const fieldError = Object.values(runner.fieldErrors).flat()[0];
  return (
    <Modal open onClose={onClose} title={title}
      footer={<><button type="button" className="abtn-light" onClick={onClose}>Close</button>
        <button type="submit" form={`${id}-form`} className="abtn-dark" disabled={runner.busy || tooShort}>{submitLabel}</button></>}>
      <form id={`${id}-form`} onSubmit={(e) => { e.preventDefault(); onSubmit(text); }}>
        {intro && <div className="mb-4 text-sm text-neutral-700">{intro}</div>}
        <label htmlFor={`${id}-text`} className="label">{label}</label>
        <textarea id={`${id}-text`} rows={4} className="input" value={text} maxLength={maxLength} placeholder={placeholder}
          aria-describedby={`${id}-error ${id}-hint`} onChange={(e) => setText(e.target.value)} />
        <p id={`${id}-hint`} className="mt-1 text-xs text-neutral-600">At least {minLength} characters.</p>
        <ErrorText id={`${id}-error`} text={fieldError ?? runner.error} />
      </form>
    </Modal>
  );
}

/** Confirms "Ready to ship": the customer is emailed, so a wrong click matters. */
export function ReadyModal({ orderNumber, runner, onClose, onConfirm }: { orderNumber: string; runner: OrderActionRunner; onClose: () => void; onConfirm: () => void }) {
  const id = useId();
  return (
    <Modal open onClose={onClose} title={`Order #${orderNumber} is ready`}
      footer={<><button type="button" className="abtn-light" onClick={onClose}>Close</button>
        <button type="button" className="abtn-dark" disabled={runner.busy} onClick={onConfirm}><PackageCheck size={16} /> Mark as ready</button></>}>
      <p className="text-sm text-neutral-700">We&apos;ll email the customer that the order is done and will be handed to our courier within the next 2–3 days. This can&apos;t be undone.</p>
      <ErrorText id={`${id}-error`} text={runner.error} />
    </Modal>
  );
}

export interface ShipModalProps {
  readonly order: StaffOrderDto;
  readonly runner: OrderActionRunner;
  readonly onClose: () => void;
  readonly onShip: (input: { courier: string; tracking: string; notifyCustomer: boolean }) => void;
}

/** Courier, waybill number and whether to tell the customer. The server checks all three. */
export function ShipModal({ order, runner, onClose, onShip }: ShipModalProps) {
  const id = useId();
  const [courier, setCourier] = useState(order.couriers[0] ?? "");
  const [tracking, setTracking] = useState("");
  const [notifyCustomer, setNotify] = useState(true);
  const { fieldErrors } = runner;
  return (
    <Modal open onClose={onClose} title={`Ship order #${order.number}`}
      footer={<><button type="button" className="abtn-light" onClick={onClose}>Close</button>
        <button type="submit" form={`${id}-form`} className="abtn-dark" disabled={runner.busy || !tracking.trim() || !courier}><Truck size={16} /> Mark as shipped</button></>}>
      <form id={`${id}-form`} className="space-y-5" onSubmit={(e) => { e.preventDefault(); onShip({ courier, tracking, notifyCustomer }); }}>
        <div className="rounded-lg bg-neutral-50 p-4 text-sm">
          <p className="font-medium">{order.customer.name}</p>
          <p className="text-neutral-700">{[order.shipping.address, order.shipping.apartment, order.shipping.city, order.shipping.district].filter(Boolean).join(", ")}</p>
        </div>
        <div>
          <label htmlFor={`${id}-courier`} className="label">Courier</label>
          <select id={`${id}-courier`} className="input" value={courier} onChange={(e) => setCourier(e.target.value)}>
            {order.couriers.map((c) => <option key={c}>{c}</option>)}
          </select>
          <ErrorText id={`${id}-courier-error`} text={fieldErrors["courier"]?.[0]} />
        </div>
        <div>
          <label htmlFor={`${id}-tracking`} className="label">Tracking / waybill number</label>
          <input id={`${id}-tracking`} className="input font-mono uppercase" value={tracking} maxLength={30} placeholder="e.g. KB55120934"
            aria-describedby={`${id}-tracking-error`} onChange={(e) => setTracking(e.target.value)} />
          <ErrorText id={`${id}-tracking-error`} text={fieldErrors["tracking"]?.[0]} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-ink" checked={notifyCustomer} onChange={(e) => setNotify(e.target.checked)} />
          Email the tracking number to the customer
        </label>
        <ErrorText id={`${id}-error`} text={Object.keys(fieldErrors).length ? null : runner.error} />
      </form>
    </Modal>
  );
}
