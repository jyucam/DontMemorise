from matplotlib import pyplot as plt
import numpy as np

# Initialising variables (SI units)
tangential_speed0 = 300e3
r0 = 7e3
theta0 = 0.0
N = 1000
G = 6.67e-11
M = 5.97e24
initial_angular_velocity = tangential_speed0 / r0
angular_momentum = r0**2 * initial_angular_velocity
a = 1 / (2 / r0 - tangential_speed0**2 / G / M)  # Semi-major axis
T = 2 * np.pi * np.sqrt(a**3 / G / M)  # Period
dt = T / N


def angular_velocity(r):
    return angular_momentum / r**2


def radial_acceleration(r):
    return - G * M / r**2 + r * angular_velocity(r)**2


def verlet(i, r_1, r_2, theta_1):
    if i == 0:
        return r0, theta0

    if i == 1:
        # Start with zero radial velocity and use the initial acceleration.
        r_new = r0 + 0.5 * radial_acceleration(r0) * dt**2
    else:
        # Verlet integration for all subsequent radial steps.
        r_new = (
            2 * r_1
            - r_2
            + radial_acceleration(r_1) * dt**2
        )

    omega_old = angular_velocity(r_1)
    omega_new = angular_velocity(r_new)
    theta = theta_1 + (omega_old + omega_new) * dt / 2
    return r_new, theta


def coords(r, theta):
    return r * np.cos(theta), r * np.sin(theta)


def integrate():
    radii = [r0]
    angles = [theta0]

    for i in range(1, N):
        r_1 = radii[-1]
        r_2 = radii[-2] if i >= 2 else r0
        theta_1 = angles[-1]
        r_new, theta_new = verlet(i, r_1, r_2, theta_1)
        radii.append(r_new)
        angles.append(theta_new)

    return radii, angles


def plot():
    radii, angles = integrate()
    x = []
    y = []

    for r, theta in zip(radii, angles):
        x_coord, y_coord = coords(r, theta)
        x.append(x_coord)
        y.append(y_coord)

    plt.plot(x, y)
    plt.axis("equal")
    plt.xlabel("x")
    plt.ylabel("y")
    plt.show()


if __name__ == "__main__":
    plot()