from dataclasses import dataclass

from app.foods.energy import resolve_energy_kcal
from app.foods.macros import Macros, resolve_macros


@dataclass(frozen=True)
class N:
    nutrient_id: int
    amount: float


class TestResolveEnergyKcal:
    def test_prefers_1008_energy_kcal(self) -> None:
        assert resolve_energy_kcal([N(2047, 70), N(1062, 256), N(1008, 61)]) == N(1008, 61)

    def test_falls_back_to_2048_atwater_specific_before_2047_general(self) -> None:
        assert resolve_energy_kcal([N(2047, 61.8), N(2048, 55.6)]) == N(2048, 55.6)

    def test_uses_2047_when_it_is_the_only_energy_value(self) -> None:
        assert resolve_energy_kcal([N(1003, 10), N(2047, 42.7)]) == N(2047, 42.7)

    def test_ignores_kj_and_returns_none_when_no_kcal_value_exists(self) -> None:
        assert resolve_energy_kcal([N(1062, 256), N(1003, 0)]) is None
        assert resolve_energy_kcal([]) is None


class TestResolveMacros:
    def test_reads_protein_total_lipid_and_carbohydrate_by_difference(self) -> None:
        nutrients = [N(1003, 10.3), N(1004, 0.37), N(1085, 0.17), N(1005, 3.64)]
        assert resolve_macros(nutrients) == Macros(protein_g=10.3, fat_g=0.37, carbohydrate_g=3.64)

    def test_falls_back_to_nlea_fat_and_carbohydrate_by_summation(self) -> None:
        assert resolve_macros([N(1085, 90.5), N(1050, 12)]) == Macros(
            protein_g=None, fat_g=90.5, carbohydrate_g=12
        )

    def test_keeps_a_reported_zero_instead_of_falling_back(self) -> None:
        assert resolve_macros([N(1003, 0), N(1004, 0), N(1085, 5)]).fat_g == 0

    def test_returns_nones_when_nothing_is_reported(self) -> None:
        assert resolve_macros([]) == Macros(protein_g=None, fat_g=None, carbohydrate_g=None)
