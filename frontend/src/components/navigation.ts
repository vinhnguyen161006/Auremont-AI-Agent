import { CATALOG } from "../types/catalog";
import type { CatalogCategory } from "../types/catalog";
import { ZONES } from "../routes/sale/inventory/registry";

export interface NavZone {
  label: string;
  to: string;
  children: { label: string; to: string }[];
}

/** Ocean Park 1 is the only project with real data, so its product types are the menu. */
export const CATEGORIES = CATALOG[0].categories;

const ZONE_BY_SLUG = new Map(ZONES.map((zone) => [zone.slug, zone]));

/** Links for one product type. Zones in the registry own a page, and their towers are
 * anchors on it; the rest fall back to the project or group page. */
export function zoneLinks(category: CatalogCategory): NavZone[] {
  return category.groups.map((group) => {
    const zone = ZONE_BY_SLUG.get(group.slug);
    const projects = group.projects.filter((project) => project.projectId);

    if (zone) {
      const to = `/inventory/${zone.categorySlug}/${zone.slug}`;
      const anchors =
        zone.subAnchors ??
        (group.projects.length > 1
          ? projects.map((project) => ({ label: project.name, anchorId: project.projectId as string }))
          : []);
      return {
        label: group.name,
        to,
        children: anchors.map((anchor) => ({ label: anchor.label, to: `${to}#${anchor.anchorId}` })),
      };
    }

    if (group.projects.length === 1 && projects.length === 1) {
      return { label: group.name, to: `/inventory/project/${projects[0].projectId}`, children: [] };
    }

    return {
      label: group.name,
      to: `/inventory/group/${group.slug}`,
      children: projects.map((project) => ({
        label: project.name,
        to: `/inventory/project/${project.projectId}`,
      })),
    };
  });
}
