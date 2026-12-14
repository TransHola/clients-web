/**
 * optimization-solver.ts
 * Core Mathematical Engine for "Zero-Touch" intent-based charter quoting.
 * Solves the Unbounded Knapsack problem to map raw passenger intent to an optimized Fleet Array.
 */

export interface VehicleSpec {
    id: string;
    name: string;
    capacity: number;
    // Exact unit operating quote or cost index for this trip
    baseCostIndex: number;
    /** Maximum physically available units from the Availability Engine */
    maxAvailable?: number;
    iconName?: string;
    cat?: string;
}

export interface FleetUnit {
    vehicle: VehicleSpec;
    quantity: number;
}

export interface OptimizationResult {
    strategyName: string;
    fleet: FleetUnit[];
    totalCapacity: number;
    totalLuggage?: number;
    totalVehicles?: number;
    totalCostIndex: number;
    efficiencyRating: number; // Percentage of seats filled
    co2PerPaxKm?: number;
    badgeText?: string;
    score?: number;
    isCrossDomainMix?: boolean;
}

function inferBagsPerUnit(seats: number): number {
    if (seats >= 75) return 75;
    if (seats >= 45) return 50;
    if (seats >= 35) return 36;
    if (seats >= 27) return 30;
    if (seats >= 18) return 20;
    if (seats >= 10) return 12;
    return Math.max(3, seats - 1);
}

function inferDefraCo2GramsPerKm(seats: number): number {
    if (seats >= 75) return 920; // Double Decker (~11.4 g/seat-km)
    if (seats >= 45) return 720; // 56-Pax Charter Bus (~12.9 g/seat-km)
    if (seats >= 35) return 635; // 36-Pax Midi Coach (~17.6 g/seat-km)
    if (seats >= 27) return 565; // 33-Pax Mini Coach (~17.1 g/seat-km)
    if (seats >= 18) return 445; // 24-Pax Minibus (~18.5 g/seat-km)
    if (seats >= 10) return 285; // 14-Pax Van / Sprinter (~20.4 g/seat-km)
    if (seats >= 6) return 210;  // Executive SUV / MPV
    return 148;                  // Sedan
}

function computeComfortCurve(seatEfficiency: number, spareSeats: number, totalVehicles: number): number {
    const eff = Math.max(0, Math.min(1, seatEfficiency));
    if (eff >= 0.84 && eff <= 0.96) return 1.0;
    if (eff > 0.96) return totalVehicles >= 2 && spareSeats === 0 ? 0.84 : 0.93;
    if (eff >= 0.72) return 0.76 + ((eff - 0.72) / 0.12) * 0.24;
    return Math.max(0.2, (eff / 0.72) * 0.76);
}

export class OptimizationSolver {
    
    /**
     * Solves for strict uniform fleets (e.g. 2x 56-Pax Coaches), enforcing the
     * Tail-Vehicle Occupancy Rule and ranking by State-of-the-Art Multi-Criteria Utility
     * (Rate Economy + DEFRA/EEA CO2/pax-km + Minimum Fleet Count + Gaussian Comfort Curve).
     */
    static calculateUniformFleet(passengerCount: number, availableVehicles: VehicleSpec[]): OptimizationResult[] {
        const results: OptimizationResult[] = [];
        const valid = availableVehicles.filter(v => v.capacity > 0 && (v.maxAvailable === undefined || v.maxAvailable > 0));
        if (valid.length === 0) return [];

        const maxSingleCap = Math.max(...valid.map(v => v.capacity));
        const minVehicles = Math.max(1, Math.ceil(passengerCount / maxSingleCap));

        for (const vehicle of valid) {
            if (passengerCount > 30 && vehicle.capacity < 14) continue;

            const quantityRequired = Math.ceil(passengerCount / vehicle.capacity);
            if (vehicle.maxAvailable !== undefined && quantityRequired > vehicle.maxAvailable) continue;
            if (quantityRequired > minVehicles + 2 && quantityRequired > 3) continue;

            const totalCapacity = quantityRequired * vehicle.capacity;
            const totalCostIndex = quantityRequired * vehicle.baseCostIndex;
            const efficiency = (passengerCount / totalCapacity) * 100;

            // Tail-Vehicle Occupancy Rule: if multiple large buses are used, the last bus must be >= 48% occupied
            if (quantityRequired >= 2 && vehicle.capacity > 24) {
                const remPax = passengerCount - (quantityRequired - 1) * vehicle.capacity;
                const tailOccupancy = remPax / vehicle.capacity;
                if (tailOccupancy < 0.48) continue;
            }

            const estCo2PerVehicle = inferDefraCo2GramsPerKm(vehicle.capacity);
            const co2PerPaxKm = Math.round(((estCo2PerVehicle * quantityRequired) / Math.max(1, passengerCount)) * 10) / 10;

            results.push({
                strategyName: `Uniform ${vehicle.name}`,
                fleet: [{ vehicle, quantity: quantityRequired }],
                totalCapacity,
                totalCostIndex,
                efficiencyRating: Number(efficiency.toFixed(2)),
                co2PerPaxKm
            });
        }

        if (results.length === 0) return [];

        const minCost = Math.max(1, Math.min(...results.map(r => r.totalCostIndex)));
        const maxCost = Math.max(...results.map(r => r.totalCostIndex));
        const minCo2 = Math.max(0.1, Math.min(...results.map(r => r.co2PerPaxKm || 15)));
        const maxCo2 = Math.max(...results.map(r => r.co2PerPaxKm || 15));

        for (const r of results) {
            const totalVehicles = r.fleet.reduce((acc, f) => acc + f.quantity, 0);
            const priceRatio = minCost / Math.max(1, r.totalCostIndex);
            const priceSpread = maxCost > minCost ? (maxCost - r.totalCostIndex) / (maxCost - minCost) : 1.0;
            const priceScore = (priceRatio * 0.65 + priceSpread * 0.35) * 36;

            const co2Val = r.co2PerPaxKm || 18;
            const co2Ratio = minCo2 / Math.max(0.1, co2Val);
            const co2Spread = maxCo2 > minCo2 ? (maxCo2 - co2Val) / (maxCo2 - minCo2) : 1.0;
            const co2Score = (co2Ratio * 0.60 + co2Spread * 0.40) * 28;

            const extraVehicles = Math.max(0, totalVehicles - minVehicles);
            const countScore = extraVehicles === 0 ? 22 : extraVehicles === 1 ? 8 : 0;

            const comfortScore = computeComfortCurve(r.efficiencyRating / 100, r.totalCapacity - passengerCount, totalVehicles) * 14;
            r.score = Math.round((priceScore + co2Score + countScore + comfortScore) * 100) / 100;
        }

        const sorted = results.sort((a, b) => (b.score || 0) - (a.score || 0) || a.totalCostIndex - b.totalCostIndex);
        sorted.forEach((r, idx) => {
            const isCheapest = r.totalCostIndex <= minCost * 1.01;
            const isGreenest = (r.co2PerPaxKm || 99) <= minCo2 + 0.15;
            if (idx === 0) {
                r.badgeText = (isCheapest && isGreenest) ? 'Best Price & Lowest CO₂' : isCheapest ? 'Best Price · Optimal Fit' : 'Recommended · Optimal Value';
            } else if (isGreenest) {
                r.badgeText = 'Lowest CO₂ Footprint';
            } else if (r.totalCapacity === passengerCount) {
                r.badgeText = '100% Exact Seat Match';
            } else {
                r.badgeText = 'Extra Comfort & Luggage';
            }
        });
        return sorted;
    }

    /**
     * Solves the Unbounded Knapsack Minimum Cost problem.
     * Finds the absolute cheapest combination of mixed vehicles.
     * Dynamic Programming approach ensuring `Sum(capacity) >= passengerCount`.
     */
    static calculateEconomicalMixedFleet(passengerCount: number, availableVehicles: VehicleSpec[]): OptimizationResult | null {
        // Filter out invalid or zero-inventory vehicles
        const validVehicles = availableVehicles.filter(
            v => v.capacity > 0 && v.baseCostIndex > 0 && (v.maxAvailable === undefined || v.maxAvailable > 0)
        );
        if (validVehicles.length === 0) return null;

        // Bounded Knapsack DP (0/1 expansion of bounded available units)
        const maxOvershoot = Math.max(...validVehicles.map(v => v.capacity));
        const maxTarget = passengerCount + maxOvershoot;

        const dpCost = new Array(maxTarget + 1).fill(Infinity);
        const dpAlloc: Array<Map<string, FleetUnit> | null> = new Array(maxTarget + 1).fill(null);

        dpCost[0] = 0;
        dpAlloc[0] = new Map();

        // Expand bounded items (up to maxAvailable or ceil(maxTarget / v.capacity))
        const expandedUnits: VehicleSpec[] = [];
        for (const v of validVehicles) {
            const maxNeeded = Math.ceil(maxTarget / v.capacity);
            const limit = v.maxAvailable !== undefined ? Math.min(v.maxAvailable, maxNeeded) : maxNeeded;
            for (let c = 0; c < limit; c++) {
                expandedUnits.push(v);
            }
        }

        for (const unit of expandedUnits) {
            for (let cap = maxTarget; cap >= unit.capacity; cap--) {
                const prevCap = cap - unit.capacity;
                if (dpCost[prevCap] === Infinity || !dpAlloc[prevCap]) continue;
                const newCost = dpCost[prevCap] + unit.baseCostIndex;
                if (newCost < dpCost[cap]) {
                    dpCost[cap] = newCost;
                    const nextMap = new Map<string, FleetUnit>();
                    for (const [k, val] of dpAlloc[prevCap]!.entries()) {
                        nextMap.set(k, { vehicle: val.vehicle, quantity: val.quantity });
                    }
                    if (nextMap.has(unit.id)) {
                        nextMap.get(unit.id)!.quantity += 1;
                    } else {
                        nextMap.set(unit.id, { vehicle: unit, quantity: 1 });
                    }
                    dpAlloc[cap] = nextMap;
                }
            }
        }

        // Find the absolute minimum cost for any capacity >= passengerCount
        let minCost = Infinity;
        let optimalCapacityTarget = -1;

        for (let cap = passengerCount; cap <= maxTarget; cap++) {
            if (dpCost[cap] < minCost) {
                minCost = dpCost[cap];
                optimalCapacityTarget = cap;
            }
        }

        if (optimalCapacityTarget === -1 || minCost === Infinity || !dpAlloc[optimalCapacityTarget]) return null;

        const fleetMap = dpAlloc[optimalCapacityTarget]!;

        const efficiency = (passengerCount / optimalCapacityTarget) * 100;

        return {
            strategyName: 'Hybrid Optimal Value',
            fleet: Array.from(fleetMap.values()),
            totalCapacity: optimalCapacityTarget,
            totalCostIndex: minCost,
            efficiencyRating: Number(efficiency.toFixed(2))
        };
    }

    /**
     * Master Orchestrator: Given intent, returns the top 3 tiered quotations.
     */
    static generateQuotationMatrix(passengerCount: number, availableVehicles: VehicleSpec[]): {
        economical: OptimizationResult | null,
        recommended: OptimizationResult | null,
        premiumUniform: OptimizationResult | null
    } {
        const uniformFleets = this.calculateUniformFleet(passengerCount, availableVehicles);
        const mixedOptimal = this.calculateEconomicalMixedFleet(passengerCount, availableVehicles);

        // Economical = The absolute mathematical cheapest combination
        let economical = mixedOptimal;

        // Recommended = The cheapest Uniform fleet (business clients prefer uniformity over slight savings)
        let recommended = uniformFleets.length > 0 ? uniformFleets[0] : null;

        // Premium = The Uniform fleet with the highest BaseCostIndex per passenger (most luxurious)
        // Sort uniforms by cost descending
        const luxuryRanked = [...uniformFleets].sort((a, b) => b.totalCostIndex - a.totalCostIndex);
        let premiumUniform = luxuryRanked.length > 0 ? luxuryRanked[0] : null;

        // Edge Case: If mixed is actually more expensive? (Shouldn't happen with DP, but fallback)
        if (economical && recommended && economical.totalCostIndex > recommended.totalCostIndex) {
            economical = recommended;
        }

        return {
            economical,
            recommended,
            premiumUniform
        };
    }

    /**
     * Unified Multi-Objective Recommended Fleet Optimizer (0-Error-Tolerance Pareto Knapsack):
     * Evaluates all valid single-type and multi-type combinations within the service catalog
     * on equal footing — ranking strictly by Total Price (46 pts), True Physical CO2 g/pax-km (24 pts),
     * Seat Fit Precision (16 pts), Minimal Vehicle Count / Dispatch Simplicity (11 pts), and Luggage Fit (3 pts).
     * Eliminates redundant vehicles, low-tail oversized buses, and fragmented multi-van convoys.
     */
    static solveRecommendedFleet(passengerCount: number, availableVehicles: VehicleSpec[]): OptimizationResult[] {
        const pax = Math.max(1, Math.round(passengerCount || 1));
        const valid = availableVehicles
            .filter(v => v.capacity > 0 && v.baseCostIndex > 0 && (v.maxAvailable === undefined || v.maxAvailable > 0))
            .sort((a, b) => b.capacity - a.capacity || a.baseCostIndex - b.baseCostIndex);
        if (valid.length === 0) return [];

        const maxSingleSeats = Math.max(...valid.map(v => v.capacity));
        const hasGroup14Plus = valid.some(v => v.capacity >= 14);
        const minUnitsPossible = Math.max(1, Math.ceil(pax / maxSingleSeats));
        const maxAllowedUnits = pax <= maxSingleSeats
            ? 2
            : Math.min(30, minUnitsPossible + (pax > 250 ? 3 : 2));

        interface RawCandidate {
            fleet: FleetUnit[];
            seats: number;
            bags: number;
            units: number;
            cost: number;
            co2PerPaxKm: number;
            lowTailOversized: boolean;
            isUniform: boolean;
            score: number;
        }

        const strictCandidates: RawCandidate[] = [];
        const relaxedCandidates: RawCandidate[] = [];
        const seen = new Set<string>();

        const register = (rawUnits: FleetUnit[]) => {
            const fleet = rawUnits
                .filter(u => u.quantity > 0)
                .sort((a, b) => b.vehicle.capacity - a.vehicle.capacity || a.vehicle.baseCostIndex - b.vehicle.baseCostIndex);
            if (fleet.length === 0) return;

            for (const u of fleet) {
                if (u.vehicle.maxAvailable !== undefined && u.quantity > u.vehicle.maxAvailable) return;
            }

            const seats = fleet.reduce((s, u) => s + u.vehicle.capacity * u.quantity, 0);
            const units = fleet.reduce((s, u) => s + u.quantity, 0);
            if (seats < pax || units <= 0) return;

            const smallestSeats = fleet[fleet.length - 1].vehicle.capacity;
            // Zero-Redundancy Invariant: removing any vehicle must drop below pax
            if (units >= 2 && (seats - smallestSeats) >= pax) return;

            const sig = fleet.map(u => `${u.quantity}x${u.vehicle.id}`).join('|');
            if (seen.has(sig)) return;
            seen.add(sig);

            const bags = fleet.reduce((s, u) => s + inferBagsPerUnit(u.vehicle.capacity) * u.quantity, 0);
            const cost = Math.round(fleet.reduce((s, u) => s + u.vehicle.baseCostIndex * u.quantity, 0) * 100) / 100;
            const totalCo2 = fleet.reduce((s, u) => s + inferDefraCo2GramsPerKm(u.vehicle.capacity) * u.quantity, 0);
            const co2PerPaxKm = Math.round((totalCo2 / pax) * 10) / 10;

            const tailPax = pax - (seats - smallestSeats);
            const tailOcc = tailPax / Math.max(1, smallestSeats);
            const lowTailOversized =
                (units >= 2 && smallestSeats >= 45 && tailOcc < 0.42) ||
                (units === 1 && seats >= 33 && pax / seats < 0.35);
            const hasSmallCarInLargeGroup = pax >= 28 && hasGroup14Plus && fleet.some(u => u.vehicle.capacity < 14);

            const cand: RawCandidate = {
                fleet,
                seats,
                bags,
                units,
                cost,
                co2PerPaxKm,
                lowTailOversized,
                isUniform: fleet.length === 1,
                score: 0,
            };
            relaxedCandidates.push(cand);
            if (units <= maxAllowedUnits && !hasSmallCarInLargeGroup && !lowTailOversized) {
                strictCandidates.push(cand);
            }
        };

        // 1. Uniform Allocations
        for (const v of valid) {
            const qty = Math.ceil(pax / v.capacity);
            if (qty <= 40) register([{ vehicle: v, quantity: qty }]);
        }

        // 2. 2-Type & Tight 3-Type Allocations
        for (let i = 0; i < valid.length; i++) {
            const vi = valid[i];
            const maxQi = Math.min(25, Math.floor(pax / vi.capacity));
            for (let qi = 1; qi <= maxQi; qi++) {
                const rem = pax - qi * vi.capacity;
                if (rem <= 0) continue;
                for (let j = i + 1; j < valid.length; j++) {
                    const vj = valid[j];
                    const qj = Math.ceil(rem / vj.capacity);
                    if (qi + qj <= 30) {
                        register([{ vehicle: vi, quantity: qi }, { vehicle: vj, quantity: qj }]);
                    }
                    if (qj > 1) {
                        const rem2 = rem - (qj - 1) * vj.capacity;
                        if (rem2 > 0) {
                            for (let k = j + 1; k < valid.length; k++) {
                                const vk = valid[k];
                                if (vk.capacity >= rem2 && qi + (qj - 1) + 1 <= 30) {
                                    register([
                                        { vehicle: vi, quantity: qi },
                                        { vehicle: vj, quantity: qj - 1 },
                                        { vehicle: vk, quantity: 1 },
                                    ]);
                                }
                            }
                        }
                    }
                }
            }
        }

        const pool = strictCandidates.length >= 2 ? strictCandidates : relaxedCandidates;
        if (pool.length === 0) return [];

        const minCost = Math.max(1, Math.min(...pool.map(c => c.cost)));
        const minCo2 = Math.max(0.1, Math.min(...pool.map(c => c.co2PerPaxKm)));
        const minUnits = Math.min(...pool.map(c => c.units));

        for (const c of pool) {
            const priceScore = 46 * Math.pow(minCost / Math.max(1, c.cost), 1.35);
            const co2Score = 24 * Math.pow(minCo2 / Math.max(0.1, c.co2PerPaxKm), 1.15);
            const seatEff = Math.min(1, pax / Math.max(1, c.seats));
            const fitScore = 16 * Math.pow(seatEff, 1.10);
            const vehPenalty = 4.5 * Math.max(0, c.units - minUnits) + 1.2 * Math.max(0, c.fleet.length - 1) + (c.lowTailOversized ? 12 : 0);
            const simplicityScore = Math.max(0, 11 - vehPenalty);
            const luggageScore = 3 * Math.min(1, c.bags / pax);
            c.score = Math.round((priceScore + co2Score + fitScore + simplicityScore + luggageScore) * 100) / 100;
        }

        pool.sort((a, b) =>
            b.score - a.score ||
            a.cost - b.cost ||
            a.co2PerPaxKm - b.co2PerPaxKm ||
            a.units - b.units ||
            a.seats - b.seats
        );

        const top = pool.slice(0, 8);
        return top.map((c, idx) => ({
            strategyName: c.isUniform ? `Uniform ${c.fleet[0].vehicle.name}` : 'Optimal Fleet Combination',
            fleet: c.fleet,
            totalCapacity: c.seats,
            totalLuggage: c.bags,
            totalVehicles: c.units,
            totalCostIndex: c.cost,
            efficiencyRating: Number(((pax / c.seats) * 100).toFixed(2)),
            co2PerPaxKm: c.co2PerPaxKm,
            badgeText: idx === 0 ? 'Best Value' : (c.co2PerPaxKm < top[0].co2PerPaxKm - 0.1 ? 'Lowest CO₂' : 'Verified Fleet'),
            score: c.score,
            isCrossDomainMix: false,
        }));
    }
}
