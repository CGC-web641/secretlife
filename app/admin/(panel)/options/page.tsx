import { OptionsManager } from "@/features/catalog-admin";
import { loadAsAdmin } from "@/server/http/next-admin";
import { deleteOptionAction, saveAddOnAction, saveColourAction, saveFrameTypeAction, saveSizeAction } from "./actions";

export default async function OptionsPage() {
  const { options, canEdit } = await loadAsAdmin(async (c, rc) => ({
    options: await c.settings.options.listForAdmin(rc),
    canEdit: rc.actor.type === "admin" && rc.actor.role === "owner",
  }));
  return (
    <OptionsManager options={options} canEdit={canEdit}
      actions={{ saveSize: saveSizeAction, saveColour: saveColourAction, saveFrameType: saveFrameTypeAction, saveAddOn: saveAddOnAction, deleteOption: deleteOptionAction }} />
  );
}
