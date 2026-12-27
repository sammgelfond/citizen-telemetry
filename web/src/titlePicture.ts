/** The PICTURE style's own picture: a planet or a station painted from the player's game, or the ship from above. */

import { SYSTEMS } from "./partyMap";
import type { Title } from "./titles";
import { shipImageUrl } from "./visuals";
import { look } from "./worlds";

const LIGHT = [-0.62, -0.34, 0.7];

export async function titlePicture({ kind, picture }: Pick<Title, "kind" | "picture">, shipImages: boolean, cleared: number): Promise<string | null> {
  if (!picture) return null;
  if (kind === "ship") {
    const url = shipImageUrl(picture, shipImages, cleared);
    if (!url) return null;
    const image = new Image();
    image.src = url;
    return image.decode().then(() => url, () => null);
  }
  const body = SYSTEMS.flatMap((system) => system.bodies).find((one) => one.name === picture);
  // The size of the map's planets: `look` keeps one picture for each.
  return look(picture, 384, { light: LIGHT, air: body?.air, gas: body?.gas });
}
