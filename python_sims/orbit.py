import math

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
    return 2 * math.pi * math.sqrt(semi_major_axis**3 / MU)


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
    if not math.isfinite(tangential_speed0) or tangential_speed0 < 0:
        raise ValueError("tangential_speed0 must be finite and non-negative.")
    if not math.isfinite(r0) or r0 <= 0:
        raise ValueError("r0 must be finite and positive.")
    if not math.isfinite(radial_speed0):
        raise ValueError("radial_speed0 must be finite.")
    if not isinstance(N, int) or N < 3:
        raise ValueError("N must be an integer of at least 3.")

    kind = trajectory_type(tangential_speed0, r0, radial_speed0)
    period = orbital_period(tangential_speed0, r0, radial_speed0)

    if duration is None:
        if period is None:
            raise ValueError("duration is required for an open trajectory.")
        duration = period
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("duration must be finite and positive.")

    initial_angular_velocity = tangential_speed0 / r0
    angular_momentum = r0**2 * initial_angular_velocity
    dt = duration / N
    radii = [r0]
    angles = [0.0]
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

        theta_new = (
            angles[-1]
            + (
                angular_velocity(r_current, angular_momentum)
                + angular_velocity(r_new, angular_momentum)
            ) * dt / 2
        )
        radii.append(r_new)
        angles.append(theta_new)
        r_previous = r_current
        r_current = r_new

    return {
        "radii": radii,
        "angles": angles,
        "period": period,
        "dt": dt,
        "duration": duration,
        "trajectory_type": kind,
    }


def plot():
    from matplotlib import pyplot as plt

    data = integrate()
    radii = data["radii"]
    angles = data["angles"]
    x = [r * math.cos(theta) for r, theta in zip(radii, angles)]
    y = [r * math.sin(theta) for r, theta in zip(radii, angles)]

    plt.plot(x, y)
    plt.axis("equal")
    plt.xlabel("x")
    plt.ylabel("y")
    plt.show()


if __name__ == "__main__":
    plot()