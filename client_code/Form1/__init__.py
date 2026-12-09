import anvil.js
from ._anvil_designer import Form1Template
from anvil import *


class Form1(Form1Template):
  def __init__(self, **properties):
    super().__init__(**properties)
    self._game_module = None
    self._game = None
    self.add_event_handler("show", self._start_game)
    self.add_event_handler("hide", self._stop_game)

  def _start_game(self, **event_args):
    if self._game is not None:
      self._game.destroy()

    if self._game_module is None:
      self._game_module = anvil.js.import_from("./_/theme/airplane-game.js")

    self._game = self._game_module.mount(
      self.dom_nodes["game_canvas"],
      self.dom_nodes["refuel_button"],
      self.dom_nodes["efficiency_button"],
      self.dom_nodes["wings_button"],
      self.dom_nodes["tank_button"],
    )

  def _refuel_button_click(self, event):
    if self._game is not None:
      self._game.refuel()

  def _efficiency_button_click(self, event):
    if self._game is not None:
      self._game.buyEfficiency()

  def _wings_button_click(self, event):
    if self._game is not None:
      self._game.buyWings()

  def _tank_button_click(self, event):
    if self._game is not None:
      self._game.buyTank()

  def _stop_game(self, **event_args):
    if self._game is not None:
      self._game.destroy()
      self._game = None
