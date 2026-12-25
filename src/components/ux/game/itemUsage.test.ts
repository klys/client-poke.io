import type { InventoryItem } from "../../../context/authContext";
import { bestFishingRodTier, classifyInventoryItem } from "./itemUsage";

const item = (id: string, category: InventoryItem["category"]) =>
  ({ id, name: id, description: "", quantity: 1, category }) as InventoryItem;

// Regular players never receive the designer-only items catalog.
test("items are recognised without the designer catalog", () => {
  expect(classifyInventoryItem(item("item-superrepel", "quest"))).toEqual({ target: "none", usable: true });
  expect(classifyInventoryItem(item("item-escaperope", "quest")).usable).toBe(true);
  expect(classifyInventoryItem(item("item-townmap", "quest")).clientAction).toBe("town-map");
  expect(classifyInventoryItem(item("item-ether", "usable")).target).toBe("pokemon-move");
  expect(classifyInventoryItem(item("item-potion", "usable")).target).toBe("pokemon");
  expect(classifyInventoryItem(item("item-grnapricorn", "quest")).usable).toBe(false);
  expect(bestFishingRodTier([item("item-goodrod", "quest")])).toBe("good");
});
