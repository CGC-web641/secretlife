"use server";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import type { OptionSaveResultDto } from "@/shared/catalog";
import { DeleteOptionInput, SaveAddOnInput, SaveFrameColourInput, SaveFrameSizeInput, SaveFrameTypeInput } from "@/shared/schemas/catalog";

// "Sizes & Frames" actions (prompt 04, settings module). Staff session first; owners only in the service.

export async function saveSizeAction(input: unknown): Promise<ActionResult<OptionSaveResultDto>> {
  return performAction({
    name: "settings.size.save", schema: SaveFrameSizeInput, auth: "staff",
    handler: ({ container, rc }, data) => container.settings.options.saveSize(rc, data),
  }, input);
}

export async function saveColourAction(input: unknown): Promise<ActionResult<OptionSaveResultDto>> {
  return performAction({
    name: "settings.colour.save", schema: SaveFrameColourInput, auth: "staff",
    handler: ({ container, rc }, data) => container.settings.options.saveColour(rc, data),
  }, input);
}

export async function saveFrameTypeAction(input: unknown): Promise<ActionResult<OptionSaveResultDto>> {
  return performAction({
    name: "settings.frame_type.save", schema: SaveFrameTypeInput, auth: "staff",
    handler: ({ container, rc }, data) => container.settings.options.saveFrameType(rc, data),
  }, input);
}

export async function saveAddOnAction(input: unknown): Promise<ActionResult<OptionSaveResultDto>> {
  return performAction({
    name: "settings.add_on.save", schema: SaveAddOnInput, auth: "staff",
    handler: ({ container, rc }, data) => container.settings.options.saveAddOn(rc, data),
  }, input);
}

export async function deleteOptionAction(input: unknown): Promise<ActionResult<void>> {
  return performAction({
    name: "settings.option.delete", schema: DeleteOptionInput, auth: "staff",
    handler: ({ container, rc }, data) => container.settings.options.deleteOption(rc, data),
  }, input);
}
