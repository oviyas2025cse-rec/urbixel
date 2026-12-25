import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_NODES } from '../data/seedData';
import {
  computeCityBounds,
  generateCityBlocks,
  generateCityTrees,
  getBeaconHeight,
  getConduitRadius,
  getRiskHexColor,
  groundHeightAt,
  projectNodeToWorld,
} from './cityLayout';

test('computeCityBounds accurately spans all seeded basin nodes', () => {
  const bounds = computeCityBounds(SEED_NODES);
  assert.ok(bounds.maxLat > bounds.minLat);
  assert.ok(bounds.maxLng > bounds.minLng);
  assert.ok(bounds.maxElev > bounds.minElev);
});

test('projectNodeToWorld maps west highlands higher than east coastal outfall', () => {
  const bounds = computeCityBounds(SEED_NODES);
  const westHigh = SEED_NODES.find((n) => n.code === 'DRN-104');
  const eastOutfall = SEED_NODES.find((n) => n.code === 'DRN-114');
  assert.ok(westHigh && eastOutfall);

  const pWest = projectNodeToWorld(westHigh, bounds);
  const pEast = projectNodeToWorld(eastOutfall, bounds);

  assert.ok(pWest.x < pEast.x, 'West node should sit at lower X than east outfall');
  assert.ok(pWest.y > pEast.y, 'West highland should sit at higher terrain elevation than east outfall');
});

test('groundHeightAt is finite across full city extent and drops at the east canal', () => {
  const ridgeY = groundHeightAt(-24, -18);
  const centerY = groundHeightAt(0, 0);
  const canalY = groundHeightAt(34, 0);

  assert.ok(Number.isFinite(ridgeY) && Number.isFinite(centerY) && Number.isFinite(canalY));
  assert.ok(ridgeY > centerY);
  assert.ok(centerY > canalY);
});

test('getBeaconHeight and getConduitRadius scale monotonically', () => {
  assert.ok(getBeaconHeight(90) > getBeaconHeight(25));
  assert.equal(getBeaconHeight(-10), getBeaconHeight(0));
  assert.ok(getConduitRadius(2600) > getConduitRadius(800));
  assert.equal(getRiskHexColor('Critical'), '#FB7185');
  assert.equal(getRiskHexColor('Low'), '#00C781');
});

test('procedural city blocks and trees preserve sightlines around drainage nodes', () => {
  const bounds = computeCityBounds(SEED_NODES);
  const nodePositions = SEED_NODES.map((n) => projectNodeToWorld(n, bounds));
  const blocks = generateCityBlocks(nodePositions);
  const trees = generateCityTrees(nodePositions);

  assert.ok(blocks.length > 15, 'Should generate substantial eco-city massing');
  assert.ok(trees.length > 40, 'Should generate biophilic park and perimeter groves');

  for (const b of blocks) {
    for (const np of nodePositions) {
      const distSq = (b.x - np.x) ** 2 + (b.z - np.z) ** 2;
      assert.ok(distSq >= 14.0, `Building ${b.id} overlaps beacon clearance`);
    }
  }
});
