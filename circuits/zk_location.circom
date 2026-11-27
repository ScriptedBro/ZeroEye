pragma circom 2.1.6;

include "../node_modules/circomlib/circuits/comparators.circom";
include "../node_modules/circomlib/circuits/poseidon.circom";

template PollingUnitGeofence() {
    // Private Inputs (Never revealed to server or public)
    signal input obs_lat;
    signal input obs_lon;
    signal input observer_secret_salt;

    // Public Inputs (Known Polling Unit Bounding Box + Event ID)
    signal input pu_lat_min;
    signal input pu_lat_max;
    signal input pu_lon_min;
    signal input pu_lon_max;
    signal input event_epoch_id;

    // Public Outputs
    signal output is_inside_geofence;
    signal output anonymous_nullifier;

    // 1. Verify obs_lat >= pu_lat_min AND obs_lat <= pu_lat_max
    component latMinCheck = GreaterEqThan(64);
    latMinCheck.in[0] <== obs_lat;
    latMinCheck.in[1] <== pu_lat_min;

    component latMaxCheck = LessEqThan(64);
    latMaxCheck.in[0] <== obs_lat;
    latMaxCheck.in[1] <== pu_lat_max;

    // 2. Verify obs_lon >= pu_lon_min AND obs_lon <= pu_lon_max
    component lonMinCheck = GreaterEqThan(64);
    lonMinCheck.in[0] <== obs_lon;
    lonMinCheck.in[1] <== pu_lon_min;

    component lonMaxCheck = LessEqThan(64);
    lonMaxCheck.in[0] <== obs_lon;
    lonMaxCheck.in[1] <== pu_lon_max;

    // 3. Combine constraints
    signal lat_valid <== latMinCheck.out * latMaxCheck.out;
    signal lon_valid <== lonMinCheck.out * lonMaxCheck.out;
    is_inside_geofence <== lat_valid * lon_valid;
    is_inside_geofence === 1;

    // 4. Generate Poseidon(4) Nullifier (Prevents Sybil/Replay attacks without PII)
    // Bound to observer_secret_salt, polling unit origin bounds (pu_lat_min, pu_lon_min), and event_epoch_id.
    // Deliberately excludes raw obs_lat/obs_lon so sub-meter GPS jitter within the same polling unit & epoch
    // produces the exact same nullifier, and avoids additive (salt + epoch) collision vectors.
    component hasher = Poseidon(4);
    hasher.inputs[0] <== observer_secret_salt;
    hasher.inputs[1] <== pu_lat_min;
    hasher.inputs[2] <== pu_lon_min;
    hasher.inputs[3] <== event_epoch_id;
    anonymous_nullifier <== hasher.out;
}

component main {public [pu_lat_min, pu_lat_max, pu_lon_min, pu_lon_max, event_epoch_id]} = PollingUnitGeofence();
