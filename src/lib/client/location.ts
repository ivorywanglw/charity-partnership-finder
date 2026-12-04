export type CurrentLocation = {
	postcode: string;
	adminDistrict: string | null;
	lat: number;
	lng: number;
};

function getPosition(): Promise<GeolocationPosition> {
	return new Promise((resolve, reject) => {
		if (!navigator.geolocation) {
			reject(new Error('Geolocation is not supported in this browser'));
			return;
		}
		navigator.geolocation.getCurrentPosition(resolve, reject, {
			enableHighAccuracy: false,
			timeout: 12000,
			maximumAge: 5 * 60 * 1000
		});
	});
}

/** Resolve the nearest UK postcode for the device location via postcodes.io. */
export async function detectCurrentLocation(): Promise<CurrentLocation> {
	const pos = await getPosition();
	const { latitude: lat, longitude: lng } = pos.coords;
	const res = await fetch(
		`https://api.postcodes.io/postcodes?lon=${encodeURIComponent(String(lng))}&lat=${encodeURIComponent(String(lat))}`
	);
	if (!res.ok) throw new Error('Could not look up postcode for your location');
	const payload = (await res.json()) as {
		status?: number;
		result?: Array<{
			postcode?: string;
			admin_district?: string | null;
			latitude?: number;
			longitude?: number;
		}> | null;
	};
	const hit = payload.result?.[0];
	if (!hit) throw new Error('No UK postcode found near your location');
	const postcode = hit.postcode?.trim();
	if (!postcode) throw new Error('No UK postcode found near your location');
	return {
		postcode,
		adminDistrict: hit.admin_district ?? null,
		lat: hit.latitude ?? lat,
		lng: hit.longitude ?? lng
	};
}
