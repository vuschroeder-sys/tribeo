/** SQL for the distance in kilometres between two points on the ground, as the crow flies. */
export function distanceKm(latitudeA: string, longitudeA: string, latitudeB: string, longitudeB: string) {
  return `(12742 * asin(least(1, sqrt(
    sin(radians(${latitudeB} - ${latitudeA}) / 2) ^ 2
    + cos(radians(${latitudeA})) * cos(radians(${latitudeB})) * sin(radians(${longitudeB} - ${longitudeA}) / 2) ^ 2
  ))))`;
}
