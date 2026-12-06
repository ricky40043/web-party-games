package room

const SunshineCharacter = "vroid-sunshine"
const SunshineGame = "001-mash-sprint"

func CharacterForGame(character, gameID string) string {
	if character == SunshineCharacter && gameID != SunshineGame {
		return "bunny"
	}
	return character
}
