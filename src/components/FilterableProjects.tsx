import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Project } from "../lib/projects";
import type { Domain } from "../data/domains";

/** Visual-first ranking: 2 = cover/image/thumb, 1 = other visual/PDF, 0 = text-only. */
function visualRank(p: Project): number {
	if (p.cover) return 2;
	if (p.hasVisuals && p.assets.some((a) => a.type === "image" || a.thumb)) return 2;
	if (p.hasVisuals || p.assets.length > 0) return 1;
	return 0;
}

interface Props {
	projects: Project[];
	domains: Domain[];
	categories: string[];
}

/** #abc / #aabbcc -> rgba(..., alpha) for the text-card band. */
function tint(hex: string, alpha: number): string {
	const h = String(hex || "").replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
	if (full.length !== 6) return "rgba(0, 0, 0, 0.04)";
	const n = parseInt(full, 16);
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const NAV_KEYS = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];

export default function FilterableProjects({ projects, domains, categories }: Props) {
	// one selection per row: picking a chip replaces the previous one, clicking the
	// active chip clears the row. No multi-select by design.
	const [domain, setDomain] = useState<string | null>(null);
	const [category, setCategory] = useState<string | null>(null);
	const [visualsOnly, setVisualsOnly] = useState(false);
	const [q, setQ] = useState("");
	const domainRefs = useRef<(HTMLButtonElement | null)[]>([]);
	const categoryRefs = useRef<(HTMLButtonElement | null)[]>([]);

	// Hydrate filters from URL query string on client mount
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const d = params.get("domain");
		const c = params.get("category");
		const v = params.get("visuals");
		const query = params.get("q");
		if (d && domains.some((x) => x.slug === d)) setDomain(d);
		if (c && categories.includes(c)) setCategory(c);
		if (v === "1") setVisualsOnly(true);
		if (query) setQ(query);
	}, [domains, categories]);

	// Keep URL query string in sync for shareable filtered links
	useEffect(() => {
		const params = new URLSearchParams();
		if (domain) params.set("domain", domain);
		if (category) params.set("category", category);
		if (visualsOnly) params.set("visuals", "1");
		if (q.trim()) params.set("q", q.trim());
		const qs = params.toString();
		const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
		window.history.replaceState(null, "", next);
	}, [domain, category, visualsOnly, q]);

	const pick = (current: string | null, value: string, setter: (v: string | null) => void) =>
		setter(current === value ? null : value);

	/**
	 * WAI-ARIA radiogroup keyboard support: the arrow keys move to the next option
	 * *and* select it, Home/End jump to the ends. Without this, `role="radio"`
	 * promises keyboard navigation that plain buttons do not provide.
	 */
	const onRadioKeys = (
		event: React.KeyboardEvent<HTMLDivElement>,
		options: string[],
		current: string | null,
		setter: (v: string | null) => void,
		refs: React.MutableRefObject<(HTMLButtonElement | null)[]>,
	) => {
		if (!NAV_KEYS.includes(event.key)) return;
		event.preventDefault();
		const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
		const at = options.indexOf(current ?? "");
		let next: string;
		if (event.key === "Home") next = options[0];
		else if (event.key === "End") next = options[options.length - 1];
		else if (at < 0) next = options[0];
		else next = options[(at + (forward ? 1 : -1) + options.length) % options.length];
		setter(next);
		refs.current[options.indexOf(next)]?.focus();
	};

	const filtered = useMemo(() => {
		const needle = q.trim().toLowerCase();
		return projects
			.filter((p) => {
				if (domain && p.domain !== domain) return false;
				if (category && p.category !== category) return false;
				if (visualsOnly && visualRank(p) === 0) return false;
				if (needle) {
					const hay = (p.name + " " + p.summary + " " + p.tags.join(" ") + " " + (p.course ?? "") + " " + (p.org ?? "")).toLowerCase();
					if (!hay.includes(needle)) return false;
				}
				return true;
			})
			.sort((a, b) => {
				const vr = visualRank(b) - visualRank(a);
				if (vr !== 0) return vr;
				return a.date < b.date ? 1 : -1;
			});
	}, [projects, domain, category, visualsOnly, q]);

	const grouped = useMemo(
		() =>
			domains
				.map((d) => {
					const items = filtered.filter((p) => p.domain === d.slug);
					return {
						domain: d,
						visualItems: items.filter((p) => visualRank(p) > 0),
						textItems: items.filter((p) => visualRank(p) === 0),
						total: items.length,
					};
				})
				.filter((g) => g.total > 0),
		[filtered, domains],
	);

	const anyFilter = Boolean(domain || category || visualsOnly || q.trim());
	const clearAll = () => {
		setDomain(null);
		setCategory(null);
		setVisualsOnly(false);
		setQ("");
	};

	const domainSlugs = domains.map((d) => d.slug);

	return (
		<div>
			<div className="filter-bar">
				<input
					className="filter-search"
					type="search"
					placeholder="Search projects…"
					value={q}
					onChange={(e) => setQ(e.target.value)}
					aria-label="Search projects"
				/>
				<div
					className="chip-row"
					role="radiogroup"
					aria-label="Filter by domain"
					onKeyDown={(e) => onRadioKeys(e, domainSlugs, domain, setDomain, domainRefs)}
				>
					{domains.map((d, i) => {
						const on = domain === d.slug;
						return (
							<button
								key={d.slug}
								ref={(el) => {
									domainRefs.current[i] = el;
								}}
								type="button"
								className={"chip" + (on ? " on" : "")}
								role="radio"
								aria-checked={on}
								tabIndex={on || (domain === null && i === 0) ? 0 : -1}
								title={on ? `Clear the ${d.label} filter` : `Show only ${d.label}`}
								style={on ? { background: d.color, borderColor: d.color, color: "#fff" } : { borderColor: d.color, color: d.color }}
								onClick={() => pick(domain, d.slug, setDomain)}
							>
								{d.label}
							</button>
						);
					})}
				</div>
				<div className="chip-row">
					<div
						className="chip-row"
						role="radiogroup"
						aria-label="Filter by category"
						onKeyDown={(e) => onRadioKeys(e, categories, category, setCategory, categoryRefs)}
					>
						{categories.map((c, i) => {
							const on = category === c;
							return (
								<button
									key={c}
									ref={(el) => {
										categoryRefs.current[i] = el;
									}}
									type="button"
									className={"chip cat" + (on ? " on" : "")}
									role="radio"
									aria-checked={on}
									tabIndex={on || (category === null && i === 0) ? 0 : -1}
									title={on ? `Clear the ${c} filter` : `Show only ${c} projects`}
									onClick={() => pick(category, c, setCategory)}
								>
									{c}
								</button>
							);
						})}
					</div>
					<button
						type="button"
						className={"chip cat" + (visualsOnly ? " on" : "")}
						aria-pressed={visualsOnly}
						title="Show only projects with visible features"
						onClick={() => setVisualsOnly((v) => !v)}
					>
						Visuals only
					</button>
					{anyFilter ? (
						<button type="button" className="chip clear" onClick={clearAll}>
							Clear ✕
						</button>
					) : null}
				</div>
				<div className="result-count" role="status" aria-live="polite">
					{filtered.length} project{filtered.length === 1 ? "" : "s"}
				</div>
			</div>

			{grouped.length === 0 ? (
				<p className="empty">No projects match those filters.</p>
			) : (
				grouped.map((g) => (
					<section key={g.domain.slug} className="domain-section">
						<div className="domain-head" style={{ borderColor: g.domain.color }}>
							<h2 style={{ color: g.domain.color }}>{g.domain.label}</h2>
							<p>{g.domain.blurb}</p>
						</div>
						{g.visualItems.length > 0 ? (
							<div className="project-grid">
								{g.visualItems.map((p) => (
									<Card key={p.slug} p={p} color={p.accentColor || g.domain.color} label={g.domain.label} />
								))}
							</div>
						) : null}
						{g.textItems.length > 0 ? (
							<>
								{g.visualItems.length > 0 ? (
									<div className="text-only-divider">Text-only entries ({g.textItems.length})</div>
								) : null}
								<div className="project-grid">
									{g.textItems.map((p) => (
										<Card key={p.slug} p={p} color={p.accentColor || g.domain.color} label={g.domain.label} />
									))}
								</div>
							</>
						) : null}
					</section>
				))
			)}
		</div>
	);
}

function Card({ p, color, label }: { p: Project; color: string; label: string }) {
	const asset = p.hasVisuals ? p.assets.find((a) => a.type === "image" || a.thumb) : null;
	const coverSrc = p.cover || (asset ? (asset.type === "image" ? asset.src : asset.thumb) : null);
	const meta = [p.date.slice(0, 4), p.category, p.effort].filter(Boolean);

	return (
		<a href={`/projects/${p.slug}`} className={"project-card" + (coverSrc ? "" : " text-card")}>
			{coverSrc ? (
				<div className="card-media">
					{/* decorative: the card's own <h3> already names the project */}
					<img src={coverSrc} alt="" loading="lazy" />
				</div>
			) : (
				<div className="card-media card-media--text" style={{ background: tint(color, 0.07), color }}>
					<span>{label}</span>
				</div>
			)}
			<div className="card-body">
				<div className="card-meta">
					{meta.map((part, i) => (
						<Fragment key={`${i}-${part}`}>
							{i > 0 ? <span>·</span> : null}
							<span>{part}</span>
						</Fragment>
					))}
					{p.status ? <span className="status-pill">{p.status}</span> : null}
				</div>
				<h3>{p.name}</h3>
				{p.summary ? <p className="card-summary">{p.summary}</p> : null}
				{p.tags.length ? (
					<div className="card-tags">
						{p.tags.slice(0, 4).map((t) => (
							<span key={t} className="tag">{t}</span>
						))}
					</div>
				) : null}
			</div>
		</a>
	);
}
