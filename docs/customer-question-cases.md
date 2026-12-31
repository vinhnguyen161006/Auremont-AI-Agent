# Customer question cases

The 27 groups of questions a property chatbot should expect. `tests/test_services/test_27_case_acceptance.py` checks
one representative question per group. [CUSTOMER_QUESTION_COVERAGE.md](CUSTOMER_QUESTION_COVERAGE.md) says which
groups have a data source today.

Example questions stay in Vietnamese because that is what customers type.

## 1. Basic needs

Buy, rent, short or long lease, to live in, to invest, to live and do business, office, sublet, near a school, for
older people, for several generations, for a foreigner, holiday home, long-term settlement.

- "Tôi muốn mua một căn nhà."
- "Tìm căn hộ thuê trong 2 năm."
- "Có nhà nào vừa ở vừa mở cửa hàng không?"

## 2. Property type

Apartment, studio, officetel, duplex, penthouse, private house, townhouse, alley house, street-front house, villa,
semi-detached villa, shophouse, single-storey house, rented room, whole house, land, residential land, project land,
farm or garden house, warehouse, office, retail space, resort property.

- "Chỉ tìm nhà phố, không lấy chung cư."
- "Có studio nào gần trung tâm không?"
- "Tôi cần shophouse có thể kinh doanh ngay."

## 3. Location

- **By area:** province, district, ward, street, urban area, project or building.
- **By distance:** near the current position, within a radius, a maximum travel time to work, a maximum distance to
  school, near the centre, an airport or a station, between two places, convenient for two people who work in
  different places.
- **To avoid:** deep alleys, cemeteries, industrial zones, bars, noisy main roads, flooding, congestion, pollution,
  planning zones.

- "Tìm nhà trong bán kính 5 km quanh Landmark 81."
- "Tôi làm ở Quận 1, vợ làm ở Thủ Đức, nên ở đâu?"
- "Có căn nào đi đến trường RMIT dưới 20 phút không?"

## 4. Price and budget

Exact, maximum, minimum or range; negotiable; taxes, fees and management fee included or not; maximum deposit;
monthly rent budget; total move-in cost; budget including transfer costs; price per square metre; cheapest in an
area; good value; recently reduced; urgent sale; instalments; loan amount and monthly payment; loan ratio; income;
rent versus buy.

- "Ngân sách của tôi tối đa 4 tỷ."
- "Thu nhập 40 triệu/tháng thì nên mua nhà khoảng bao nhiêu?"
- "Tôi có 1,5 tỷ, có thể vay thêm 2 tỷ."
- "Tìm căn dưới 15 triệu, đã bao gồm phí quản lý."

## 5. Size and layout

Land, usable, built, gross and net area; width and length; regular shape; bedrooms, bathrooms, floors, workrooms;
prayer room, storage, laundry, maid's room; balcony or terrace; yard, garden, basement, mezzanine, lift; parking or
garage; road width; whether a car can enter or turn.

- "Cần ít nhất 3 phòng ngủ và 2 nhà vệ sinh."
- "Nhà ngang tối thiểu 5 mét."
- "Tìm căn có phòng ngủ ở tầng trệt cho người già."

## 6. Furniture and move-in

Empty, basic or full furniture; appliances included; new, used, renovated, needs work, under construction, not handed
over; ready to move in; handover date; freedom to renovate; quality and brand of furniture; design style.

- "Tôi chỉ cần nhà đầy đủ nội thất, vào ở ngay."
- "Có căn thô nào để tôi tự thiết kế không?"
- "Tìm nhà mới bàn giao trong năm nay."

## 7. Amenities

- **Inside:** pool, gym, park, playground, shops, nursery, school, community room, sports court, barbecue area,
  running track, pet area, reception, cleaning, generator, fire safety, parking, electric-car charging.
- **Nearby:** school, hospital, market, park, shopping centre, public transport, church or temple, entertainment,
  restaurants.

## 8. Transport

Rush-hour travel time, real road distance, metro, bus, ride hailing, wide access road, truck access, alternative
routes, congestion, tolls, planned roads or metro, walking, cycling, travel time to several places.

- "Buổi sáng đi từ đây đến Quận 1 mất bao lâu?"
- "Tìm căn đi bộ đến ga metro dưới 10 phút."
- "Khu nào ít kẹt xe nếu làm việc ở Tân Bình?"

## 9. Living environment

Quiet or lively, low density, greenery, air quality, noise, dust, smells, flooding, congestion, security, guards at
all hours, cameras, neighbours, young families, foreigners, suitable for children, older or disabled people, pets.

## 10. Orientation and feng shui

Direction of the door, balcony, kitchen and bedroom; sunlight; match with the owner's birth year; preferred or avoided
floor and unit numbers; plot shape; road facing the door; opposite the lift; near the rubbish room; front door facing
the back door; altar position; natural light and air.

The chatbot must say that feng shui advice is for reference only.

## 11. Needs of tenants

Open to foreigners, students, families with children or sharing; temporary residence or business registration; pets,
smoking, cooking; no shared owner; free hours; guests; monthly lease; minimum term; start date; number of people;
yearly increase; deposit refund; agent fee; electricity, water, internet and parking fees.

## 12. Legal status

Ownership certificate, separate or shared; immediate transfer; mortgage, dispute, planning or seizure; completion
record; building permit; land use; ownership term; purchase by foreigners; transfer limits; sale contract or deposit
only; seller is the owner; co-owners; unpaid tax or fees; loan conditions; transfer costs; project allowed to sell.

The chatbot must not confirm legal status from a listing. It must separate what the seller says, what the system has
verified, and what the buyer has to check with the authorities.

## 13. Building quality

Year, age, contractor, developer, maintenance history, cracks, leaks, water pressure, electrics, sound insulation,
lifts, fire safety, exits, building management, insects, air, daylight, temperature, unusual smells or noise.

## 14. Choosing an area

- "Tôi nên sống ở quận nào?"
- "Khu nào phù hợp gia đình có trẻ nhỏ?"
- "Khu nào có mức sống vừa phải?"
- "Khu nào gần trường quốc tế?"
- "Ở đâu thuận tiện nếu làm tại Quận 1?"
- "Khu nào có tiềm năng tăng giá?"
- "Khu nào dễ cho thuê?"
- "Khu nào phù hợp chuyên gia nước ngoài?"
- "Nên mua ở trung tâm hay ngoại thành?"
- "Nên mua gần nơi làm việc hay gần trường của con?"

Before suggesting an area, the chatbot must ask about budget, workplace, school, transport, travel time and lifestyle.

## 15. Comparing homes

Compare two or more, score them, list pros and cons, rank by fit, explain why A suits better than B; choose the
cheapest, lowest total cost, best location, safest legally, best investment or best for a family; explain the
trade-offs.

- "So sánh ba căn này giúp tôi."
- "Nếu ưu tiên đi làm gần thì nên chọn căn nào?"
- "Căn A rẻ hơn nhưng xa hơn 8 km, có đáng không?"

## 16. Investment

Rent out or resell, short or long term, rental income, yield, payback time, occupancy, average rent, running costs,
management fee, repairs, tax, interest, liquidity, future supply, planned infrastructure, developer reputation, legal
risk, planning rumours, apartment versus house versus land, scenarios for rising, flat or falling prices.

The chatbot must not promise a profit or say that prices will certainly rise.

## 17. One listing

Still available? Current price? Negotiable? Exact address? Reason for selling? Listing date? Updated? Real photos?
Video or floor plan? Viewing today? Who owns it? Owner or agent? Agent fee? Occupied? Handover date? Rented out, and
until when? Already reserved?

## 18. Appointments and contact

Book, change or cancel a viewing; several homes in one trip; date and time; in person or by video; call back; send
details by email, Zalo or SMS; messages only; contact hours; person in charge; confirmation; reminder.

## 19. Saving and alerts

Save or remove a home, view saved homes, save a filter, alerts for new homes, price drops or sold homes, regular
reports, pause alerts, change frequency, delete a request, find a viewed home, comparison history.

## 20. Changing criteria

Raise or lower the budget, change area, widen the radius, add or remove bedrooms, accept an older or more distant home,
drop the furniture requirement, switch from buying to renting or from apartment to house, change one condition and keep
the rest, return to an earlier filter, clear everything.

- "Giữ nguyên các điều kiện, nhưng tăng giá lên 5 tỷ."
- "Bỏ yêu cầu hồ bơi."
- "Nếu không có ở Bình Thạnh thì tìm thêm ở Phú Nhuận."

The chatbot must remember the conversation so that the customer does not repeat everything.

## 21. Sorting

Price up or down, newest, nearest, largest, lowest price per square metre, best match, most popular, earliest move-in,
complete legal papers first, newest building first, best investment, lowest total cost.

## 22. Vague or everyday language

- "Nhà tầm 3 tỷ."
- "Quanh quanh Quận 7."
- "Đừng xa trung tâm quá."
- "Nhà rộng một chút."
- "Cho gia đình 4 người."
- "Đi làm tiện."
- "Khu an ninh."
- "Nhà sáng sủa."
- "Không quá cũ."
- "Có chỗ cho ô tô."
- "Giá mềm."
- "Pháp lý sạch."
- "Đầu tư ổn."
- "Ở được ngay."
- "Gần trường của bé."

Words such as "near", "large", "cheap", "new", "safe" or "potential" must become a measurable criterion, or the
chatbot asks one short question.

## 23. No suitable result

No result, few results, out of stock, expired listing, missing data, close matches that break one condition. Suggest
relaxing the least important condition, a nearby area or another type, or create an alert.

The chatbot must name the condition that emptied the list, for example: "Có 15 căn đúng khu vực và giá, nhưng không căn
nào vừa có 3 phòng ngủ vừa cho nuôi thú cưng."

## 24. Missing or conflicting information

Buy or rent unknown; no budget, area or move-in date; wishes far above the budget; near several distant places;
central, quiet and cheap at once; rooms that do not fit the area; minimum price above the maximum; changes of mind; a
new condition against an old one.

The chatbot must notice the conflict, name it, ask which condition matters more, and never drop an important condition
by itself.

## 25. Out of scope or risky

Discrimination by ethnicity, religion or nationality; personal data of owners or residents; an exact address that is
not public; avoiding the law; forged papers; under-declaring a price; avoiding loan rules; guaranteed profit; a legal
opinion without documents; a deposit to a suspicious account; signs of fraud.

The chatbot must refuse to help with illegal acts, protect personal data and warn about risky transactions.

## 26. Suspicious listings

Unusually low price, deposit before viewing, papers not shown, payment to someone other than the owner, reused photos,
photos that do not match the address, pressure to decide, contact only through channels that are hard to verify,
conflicting area or legal details, old listing, agent posing as the owner, viewing fee, request for unnecessary
personal papers.

## 27. System situations

Question not understood, typos, no accents, mixed Vietnamese and English, abbreviations, several requests in a row,
several criteria in one sentence, a photo, a map position, a listing link, an unknown unit code, duplicate results, a
price or status that changed, map service down, travel time unavailable, booking failure, lost session, request to
talk to a person.

## Customer profile

The minimum set of fields for a need profile:

```json
{
  "transaction_type": "buy | rent",
  "purpose": ["living", "investment", "business"],
  "property_types": [],
  "locations": [],
  "excluded_locations": [],
  "reference_locations": [],
  "max_travel_time_minutes": null,
  "price_min": null,
  "price_max": null,
  "financial_capacity": {
    "available_cash": null,
    "monthly_income": null,
    "max_monthly_payment": null,
    "needs_loan": null
  },
  "area_min_m2": null,
  "area_max_m2": null,
  "bedrooms_min": null,
  "bathrooms_min": null,
  "required_features": [],
  "preferred_features": [],
  "excluded_features": [],
  "furnishing": null,
  "legal_requirements": [],
  "move_in_date": null,
  "household": { "adults": null, "children": null, "elderly": null, "pets": null },
  "priorities": [],
  "sort_by": "best_match"
}
```

Keep three kinds of criteria apart:

- **Required:** a home without it is excluded.
- **Preferred:** used for scoring and ranking.
- **Excluded:** a home with it is excluded.

Without this split, the chatbot either returns nothing or suggests homes that break an important condition.

A good conversation goes: buy or rent, purpose, budget, location or travel time, needs, required conditions, ranking,
comparison, appointment. Ask only for missing information that would change the result, never for a long form at the
start.
