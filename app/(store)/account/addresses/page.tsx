import type { Metadata } from "next";
import { AddressBook } from "@/features/customer-account";
import { loadAsCustomer } from "@/server/http/next-customer";
import { MAX_ADDRESSES } from "@/server/modules/customers";
import { addAddressAction, removeAddressAction, setDefaultAddressAction, updateAddressAction } from "../actions";

export const metadata: Metadata = { title: "Addresses" };

export default async function AddressesPage() {
  const addresses = await loadAsCustomer("/account/addresses", (c, rc) => c.customers.addresses.listAddresses(rc));
  return (
    <div className="space-y-6">
      <h1 className="h-display text-2xl">Addresses</h1>
      <AddressBook addresses={addresses} max={MAX_ADDRESSES}
        actions={{ add: addAddressAction, update: updateAddressAction, remove: removeAddressAction, setDefault: setDefaultAddressAction }} />
    </div>
  );
}
