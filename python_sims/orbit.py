import numpy as np

G = 6.67e-11
M = 5.97e24
MU = G * M


def specific_energy(tangential_speed0, r0, radial_speed0):
    return (
        0.5 * (radial_speed0**2 + tangential_speed0**2)
        - MU / r0
    )


def trajectory_type(tangential_speed0, r0, radial_speed0):
    energy = specific_energy(tangential_speed0, r0, radial_speed0)
    if energy < 0:
        return "ellipse"
    if energy == 0:
        return "parabola"
    return "hyperbola"


def orbital_period(tangential_speed0, r0, radial_speed0):
    energy = specific_energy(tangential_speed0, r0, radial_speed0)
    if energy >= 0:
        return None
    semi_major_axis = -MU / (2 * energy)
    return float(2 * np.pi * np.sqrt(semi_major_axis**3 / MU))


def angular_velocity(r, angular_momentum):
    return angular_momentum / r**2


def radial_acceleration(r, angular_momentum):
    return (
        -MU / r**2
        + r * angular_velocity(r, angular_momentum)**2
    )


def integrate(
    tangential_speed0=300e3,
    r0=7e3,
    radial_speed0=0,
    N=1000,
    duration=None,
):
    if not np.isfinite(float(tangential_speed0)) or tangential_speed0 < 0:
        raise ValueError("tangential_speed0 must be finite and non-negative.")
    if not np.isfinite(float(r0)) or r0 <= 0:
        raise ValueError("r0 must be finite and positive.")
    if not np.isfinite(float(radial_speed0)):
        raise ValueError("radial_speed0 must be finite.")
    if isinstance(N, bool) or not isinstance(N, int) or N < 3:
        raise ValueError("N must be an integer of at least 3.")

    kind = trajectory_type(tangential_speed0, r0, radial_speed0)
    period = orbital_period(tangential_speed0, r0, radial_speed0)

    if duration is None:
        if period is None:
            raise ValueError("duration is required for an open trajectory.")
        duration = period
    if not np.isfinite(float(duration)) or duration <= 0:
        raise ValueError("duration must be finite and positive.")

    initial_angular_velocity = tangential_speed0 / r0
    angular_momentum = r0**2 * initial_angular_velocity
    dt = duration / N
    radii = np.empty(N, dtype=np.float64)
    radii[0] = r0
    r_previous = r0
    r_current = r0

    for i in range(1, N):
        if i == 1:
            r_new = (
                r0
                + radial_speed0 * dt
                + 0.5 * radial_acceleration(r0, angular_momentum) * dt**2
            )
        else:
            r_new = (
                2 * r_current
                - r_previous
                + radial_acceleration(r_current, angular_momentum) * dt**2
            )

        if r_new <= 0:
            raise ValueError("The trajectory reaches r <= 0.")

        radii[i] = r_new
        r_previous = r_current
        r_current = r_new

    omega = angular_velocity(radii, angular_momentum)
    angles = np.empty(N, dtype=np.float64)
    angles[0] = 0.0
    angles[1:] = np.cumsum(0.5 * (omega[:-1] + omega[1:]) * dt)

    return {
        "radii": radii.tolist(),
        "angles": angles.tolist(),
        "period": float(period) if period is not None else None,
        "dt": float(dt),
        "duration": float(duration),
        "trajectory_type": kind,
    }