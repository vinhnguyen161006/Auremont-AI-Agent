// Building blocks shared by every zone page. They were previously nested inside
// the single 1866-line CategoryDetailPage; extracting them lets each zone live in
// its own file without duplicating the layout primitives.
import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon } from "../../../components/Icons";
import { fetchProjectDetail, type ProjectFullDetail } from "../../../api/projects";

export interface ImageTab {
  label: string;
  src: string;
}

export interface MapPin {
  number: number;
  name: string;
  left: string;
  top: string;
  /** Overrides the default pin colour, used where one pin must stand out from
   * the rest on the same map (e.g. the highlighted tower on Metropolitan). */
  color?: string;
}

/** Browsable photos. Nothing moves on its own: the visitor pages through. */
export function PhotoViewer({ images, alt, wide = false }: { images: string[]; alt: string; wide?: boolean }) {
  const [active, setActive] = useState(0);
  const step = (offset: number) => setActive((index) => (index + offset + images.length) % images.length);

  return (
    <div className={`photo-viewer ${wide ? "photo-viewer--wide" : ""}`}>
      <img src={images[active]} alt={alt} />
      {images.length > 1 && (
        <div className="photo-viewer-nav">
          <button type="button" onClick={() => step(-1)} aria-label="Ảnh trước"><ChevronLeftIcon size={18} /></button>
          <span aria-live="polite">{active + 1} / {images.length}</span>
          <button type="button" onClick={() => step(1)} aria-label="Ảnh sau"><ChevronRightIcon size={18} /></button>
        </div>
      )}
    </div>
  );
}

/** Title, tagline and lead photo at the top of every catalogue page. */
export function CatalogueHeader({
  title,
  tagline,
  back,
  images,
}: {
  title: string;
  tagline?: string | null;
  back: { to: string; label: string };
  images: string[];
}) {
  return (
    <header className="catalogue-head">
      <Link to={back.to} className="detail-back">
        <ArrowLeftIcon size={15} />
        {back.label}
      </Link>
      <h1 className="catalogue-title">{title}</h1>
      {tagline && <p className="catalogue-tagline">{tagline}</p>}
      {images.length > 0 && <PhotoViewer key={images[0]} images={images} alt={title} wide />}
    </header>
  );
}

// Floor-plan tab component — reused for Palma (2 towers), Beverly (4 towers),
// and other sub-zones going forward; just swap the title + tab list.
export function FloorPlanTabs({
  title,
  tabs,
  compact = false,
}: {
  /** Left out when the surrounding section already carries the heading. */
  title?: string;
  tabs: ImageTab[];
  /** true = cap the image height, for location/rendering images that are
   * unusually wide or tall, to avoid taking up too much vertical space
   * (e.g. Ngọc Trai's "Location & Rendering" section). */
  compact?: boolean;
}) {
  const [active, setActive] = useState(0);

  return (
    <section className="section-block">
      {title && <h2 className="section-title">{title}</h2>}
      <div className="tabs" role="tablist" aria-label={title ?? "Mặt bằng"}>
        {tabs.map((t, i) => (
          <button
            key={t.label}
            type="button"
            role="tab"
            aria-selected={active === i}
            className="tab"
            onClick={() => setActive(i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="plan-sheet">
        <img
          src={tabs[active].src}
          alt={`Mặt bằng ${tabs[active].label}`}
          className={compact ? "plan-sheet-compact" : undefined}
        />
      </div>
    </section>
  );
}

// The layout images already contain full info (unit type, tower, floor, unit
// count, usable/construction area) plus a key plan baked in — only the display
// layout needs to switch to a vertical sidebar (more compact than the old 3-column
// grid); no extra data is needed.
export function SidebarLayoutTabs({ title, tabs }: { title: string; tabs: ImageTab[] }) {
  const [active, setActive] = useState(0);

  return (
    <section className="section-block">
      <h2 className="section-title">{title}</h2>
      <div className="layout-sidebar">
        <div className="layout-sidebar-nav">
          {tabs.map((t, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={active === i}
              className={`layout-sidebar-tab ${active === i ? "is-active" : ""}`}
              onClick={() => setActive(i)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="plan-sheet">
          <img src={tabs[active].src} alt={tabs[active].label} />
        </div>
      </div>
    </section>
  );
}

// Unit layout images shown as a plain grid, for zones whose layouts carry no
// per-image size figure (Zenpark, Pavilion, Zurich).
export function LayoutGallery({ title, layouts }: { title: string; layouts: ImageTab[] }) {
  return (
    <section className="section-block">
      <h2 className="section-title">{title}</h2>
      <div className="layout-gallery">
        {layouts.map((l, i) => (
          <div key={i} className="layout-gallery-card">
            <img src={l.src} alt={l.label} />
            <p>{l.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

// Pricing read live from the API (not hardcoded) — shares the same logic as the
// project detail page (fetchProjectDetail).
export function PriceTable({ projectId }: { projectId: string }) {
  const [detail, setDetail] = useState<ProjectFullDetail | null>(null);

  useEffect(() => {
    fetchProjectDetail(projectId)
      .then(setDetail)
      .catch(() => setDetail(null));
  }, [projectId]);

  if (!detail || detail.pricing.length === 0) return null;

  // Most projects have one flat list of tiers. A project whose pricing spans more than
  // one tiểu khu (The Sapphire: Sapphire 1 + Sapphire 2) repeats the same apartment types
  // once per sub-zone — without a group label those read as duplicate, unexplained rows
  // ("Studio" appearing twice with two different size ranges). Only add the extra
  // sub-heading when it is actually needed, so every other project's table is unchanged.
  const subZones = Array.from(new Set(detail.pricing.map((p) => p.subZone).filter((v): v is string => Boolean(v))));
  const showSubZoneGroups = subZones.length > 1;

  return (
    <section className="section-block">
      <h2 className="section-title">Bảng giá {detail.name}</h2>
      <p className="prose">
        Đây là <strong>khoảng giá thấp nhất và cao nhất</strong> do chủ đầu tư công bố để Quý khách cân đối trước khi
        đặt chỗ. Giá từng căn phụ thuộc vào vị trí tòa, khoảng tầng, hướng ban công và thời điểm ra hàng, và chỉ được
        công bố khi dự án ra mắt chính thức.
      </p>
      <div className="data-table-wrap price-table">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Loại hình</th>
              <th scope="col">Diện tích</th>
              <th scope="col">Giá bán</th>
            </tr>
          </thead>
          <tbody>
            {detail.pricing.map((p, i) => {
              const startsNewGroup = showSubZoneGroups && p.subZone && detail.pricing[i - 1]?.subZone !== p.subZone;
              return (
                <Fragment key={`${p.subZone ?? ""}-${p.apartmentType}-${i}`}>
                  {startsNewGroup && (
                    <tr className="price-table-group">
                      <th scope="colgroup" colSpan={3}>{p.subZone}</th>
                    </tr>
                  )}
                  <tr>
                    <th scope="row">{p.apartmentType}</th>
                    <td>{p.sizeRange}</td>
                    <td>{p.priceRange}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// An image with numbered pins overlaid at percentage positions. Pin coordinates
// are visually estimated against each zone's centre — the source images carry no
// labels, so they are not survey-accurate.
export function PinnedLocationMap({
  image,
  alt,
  pins,
  title,
}: {
  image: string;
  alt: string;
  pins: MapPin[];
  title?: string;
}) {
  return (
    <section className="section-block">
      {title && <h2 className="section-title">{title}</h2>}
      <div className="location-map-wrap">
        <img src={image} alt={alt} className="location-map-img" />
        {pins.map((loc) => (
          <div key={loc.name} className="location-pin" style={{ left: loc.left, top: loc.top }}>
            <span className="location-pin-label">{loc.name}</span>
            <span className="location-pin-dot" style={loc.color ? { background: loc.color } : undefined}>
              {loc.number}
            </span>
          </div>
        ))}
      </div>
      {/* Phones show numbered dots only, because the name labels would cover each other. */}
      <ul className="location-legend">
        {pins.map((loc) => (
          <li key={loc.name}>
            <span className="location-pin-dot" style={loc.color ? { background: loc.color } : undefined}>
              {loc.number}
            </span>
            {loc.name}
          </li>
        ))}
      </ul>
    </section>
  );
}

// A single full-width image, used where a zone shows a master plan or landscape
// shot with no pins or tabs attached.
export function SoloImage({ src, alt }: { src: string; alt: string }) {
  return (
    <section className="section-block">
      <div className="location-map-wrap">
        <img src={src} alt={alt} className="location-map-img" />
      </div>
    </section>
  );
}

// Opens each sub-zone or shop-row block so readers can tell zones apart while scrolling.
export function ZoneHeaderBanner({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="zone-heading">
      <h2 className="section-title">{title}</h2>
      {subtitle && <p className="section-sub">{subtitle}</p>}
    </div>
  );
}

// Spotlight for a sub-zone (unlike Lumière/Metropolitan, which are zones) —
// reuses the real "detail.description" from the API instead of hand-written copy,
// since the API description is already thorough (closely matches the reference
// source). Reused for Beverly/London/Paris below by swapping projectId + image.
export function TowerSpotlight({
  projectId,
  image,
  hideImage = false,
}: {
  projectId: string;
  image: string;
  /** true = hide the image block on the right, showing only the intro text. */
  hideImage?: boolean;
}) {
  const [detail, setDetail] = useState<ProjectFullDetail | null>(null);

  useEffect(() => {
    fetchProjectDetail(projectId)
      .then(setDetail)
      .catch(() => setDetail(null));
  }, [projectId]);

  if (!detail) return null;

  return (
    <section className={hideImage ? "section-block" : "split section-block"}>
      <div className="prose">
        <h2 className="section-title">Tiểu khu {detail.name}</h2>
        <p>{detail.description}</p>
      </div>
      {!hideImage && <img className="split-image" src={image} alt={detail.name} />}
    </section>
  );
}

export function AmenityPhotoBanner({
  title,
  paragraphs,
  photos,
  fit = "cover",
}: {
  title: string;
  paragraphs: string[];
  photos: ImageTab[];
  /** "contain" for graphic/poster-style images with text close to the edge
   * (e.g. the Villa photo set) — "cover" (default) crops to fill the frame,
   * which suits real photographs. */
  fit?: "cover" | "contain";
}) {
  return (
    <section className="section-block">
      <h2 className="section-title">{title}</h2>
      <div className="prose">
        {paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      <div className="amenity-grid">
        {photos.map((p) => (
          <figure key={p.label} className={fit === "contain" ? "amenity-photo amenity-photo--contain" : "amenity-photo"}>
            <img src={p.src} alt={p.label} loading="lazy" />
            <figcaption>{p.label}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
