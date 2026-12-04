/** OpenCharities register IDs → identifiers used by 360Giving award records. */
export function grantOrganisationId(id: string): string {
	const ew = /^ew\/(\d{1,10})$/i.exec(id);
	if (ew) return `GB-CHC-${ew[1]}`;
	const sc = /^sc\/(?:SC)?(\d{6})$/i.exec(id);
	if (sc) return `GB-SC-SC${sc[1]}`;
	const ni = /^ni\/(?:NIC)?(\d{6})$/i.exec(id);
	if (ni) return `GB-NIC-${ni[1]}`;
	return id;
}
